import { ActionIcon, Alert, Button, Group, Modal, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError, apiGet, apiPost, type Item, type List, type Lot, type ReprocessOrder, type Warehouse } from '../lib/api'
import { qty as fmtQty, money, unitCost } from '../lib/format'
import { uuidv7 } from '../lib/uuid7'
import { PageHeader } from '../components/Page'
import { LotLink } from '../components/LotLink'
import { FieldRow, ModalFoot, RequiredLabel, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

// Yeniden işleme (Görev 3: "yeniden işleme … hareketleri lot bazında kaydedilir"). Girdi lotları
// depodan tüketilir, yeni bir lot üretilir; maliyet aktarılır ve izleme bağlantısı kurulur.

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

export default function Reprocess() {
  const { t, locale } = useI18n()
  const [opened, { open, close }] = useDisclosure(false)
  const { data, isLoading, error } = useQuery({
    queryKey: ['reprocess-orders'],
    queryFn: () => apiGet<List<ReprocessOrder>>('/reprocess-orders'),
  })
  return (
    <>
      <PageHeader eyebrow="Lotları tüketip yeni lot üret; maliyet ve izlenebilirlik aktarılır" title="Yeniden İşleme"
        actions={<Button leftSection={<IconPlus size={16} />} onClick={open}>{t('Yeni yeniden işleme')}</Button>} />
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Emir</Table.Th><Table.Th>Tarih</Table.Th><Table.Th>Depo</Table.Th><Table.Th>Girdi lotları</Table.Th>
              <Table.Th>Çıktı lotu</Table.Th><Table.Th ta="right">Miktar</Table.Th><Table.Th ta="right">Toplam maliyet</Table.Th>
              <Table.Th ta="right">Birim maliyet</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.items.map((o) => (
              <Table.Tr key={o.id}>
                <Table.Td>{o.order_no}</Table.Td>
                <Table.Td>{new Date(o.created_at).toLocaleDateString(locale)}</Table.Td>
                <Table.Td>{o.warehouse_code}</Table.Td>
                <Table.Td>
                  {o.inputs.map((i) => <Text key={i.lot_id} size="xs"><LotLink lotId={i.lot_id} lotNo={i.lot_no} />: {fmtQty(i.qty, i.uom)}</Text>)}
                </Table.Td>
                <Table.Td>
                  {o.output_lot_id && o.output_lot_no && <LotLink lotId={o.output_lot_id} lotNo={o.output_lot_no} />}
                  <Text size="xs" c="dimmed">{o.output_item_name}</Text>
                </Table.Td>
                <Table.Td ta="right">{fmtQty(o.output_qty, o.output_uom)}</Table.Td>
                <Table.Td ta="right">{money(o.total_cost)}</Table.Td>
                <Table.Td ta="right">{unitCost(o.output_unit_cost)}</Table.Td>
              </Table.Tr>
            ))}
            {data.items.length === 0 && (
              <Table.Tr><Table.Td colSpan={8}><Text c="dimmed" size="sm">{t('Henüz yeniden işleme kaydı yok')}</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      )}
      {opened && <NewReprocessModal onClose={close} />}
    </>
  )
}

interface InputLine { key: number; lotId: string | null; qty: number | '' }
let nextKey = 1

function NewReprocessModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [warehouseId, setWarehouseId] = useState<string | null>(null)
  const [inputs, setInputs] = useState<InputLine[]>([{ key: nextKey++, lotId: null, qty: '' }])
  const [itemId, setItemId] = useState<string | null>(null)
  const [outQty, setOutQty] = useState<number | ''>('')
  const [lotNo, setLotNo] = useState('')
  const [note, setNote] = useState('')
  const [id] = useState(uuidv7) // idempotency anahtarı

  const warehouses = useQuery({ queryKey: ['warehouses'], queryFn: () => apiGet<List<Warehouse>>('/warehouses') })
  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => apiGet<List<Item>>('/items', { is_active: 'true' }) })
  const lots = useQuery({
    queryKey: ['lots', 'active', warehouseId],
    queryFn: () => apiGet<List<Lot>>('/lots', { status: 'active', warehouse_id: warehouseId ?? undefined, limit: '500' }),
    enabled: !!warehouseId,
  })

  const create = useMutation({
    mutationFn: () => apiPost<ReprocessOrder>('/reprocess-orders', {
      id, warehouse_id: warehouseId, note: note || undefined,
      inputs: inputs.map((i) => ({ lot_id: i.lotId, qty: String(i.qty) })),
      output: { item_id: itemId, qty: String(outQty), lot_no: lotNo || undefined },
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['reprocess-orders'] }); qc.invalidateQueries({ queryKey: ['lots'] }); onClose() },
  })

  // Girdiler seçilen depodan tüketilir: yalnızca o depoda stoğu olan lotlar ve o depodaki miktar gösterilir.
  const lotOptions = (lots.data?.items ?? []).map((x) => {
    const qty = x.balances?.find((b) => b.warehouse_id === warehouseId)?.qty_on_hand ?? '0'
    return { value: x.id, label: `${x.lot_no} · ${x.item_name} (${fmtQty(qty, x.uom)})` }
  })
  const outUom = items.data?.items.find((i) => i.id === itemId)?.base_uom

  const update = (key: number, patch: Partial<InputLine>) => setInputs((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const inputsValid = inputs.length > 0 && inputs.every((i) => i.lotId && i.qty !== '' && i.qty > 0)
  const outQtyValid = outQty !== '' && outQty > 0
  const valid = !!warehouseId && !!itemId && outQtyValid && inputsValid

  return (
    <Modal opened onClose={onClose} title={t('Yeni yeniden işleme')} size={1040}>
      <Stack gap="sm">
        {create.error && <Alert color="red">{err(create.error)}</Alert>}
        <div className="modal-grid">
          <div className="modal-col">
            <Select {...required('Depo (girdi buradan çıkar, çıktı buraya girer)', !!warehouseId)} placeholder={t('Depo seçin')} value={warehouseId}
              onChange={(v) => { setWarehouseId(v); setInputs((ls) => ls.map((l) => ({ ...l, lotId: null }))) }}
              data={warehouses.data?.items.filter((w) => w.warehouse_type !== 'external_producer')
                .map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })) ?? []} />
            <div>
              <Text size="sm" fw={500} mb={4}><RequiredLabel label="Girdi lotları" filled={inputsValid} /></Text>
              <Stack gap="xs">
                {inputs.map((l) => (
                  <Group key={l.key} gap="xs" wrap="nowrap">
                    <Select flex={1} searchable placeholder={warehouseId ? t('Lot') : t('Önce depo seçin')} disabled={!warehouseId} value={l.lotId}
                      onChange={(v) => update(l.key, { lotId: v })} nothingFoundMessage={t('Bu depoda stoğu olan lot yok')} data={lotOptions} />
                    <NumberInput w={130} placeholder={t('Miktar')} min={0} decimalScale={3} hideControls value={l.qty}
                      onChange={(v) => update(l.key, { qty: typeof v === 'number' ? v : '' })} />
                    <ActionIcon variant="subtle" color="red" aria-label={t('Satırı sil')} disabled={inputs.length === 1}
                      onClick={() => setInputs((ls) => ls.filter((x) => x.key !== l.key))}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Group>
                ))}
              </Stack>
              <Button mt={4} size="compact-sm" variant="subtle" leftSection={<IconPlus size={14} />}
                onClick={() => setInputs((ls) => [...ls, { key: nextKey++, lotId: null, qty: '' }])}>
                {t('Girdi ekle')}
              </Button>
            </div>
          </div>
          <div className="modal-col modal-side">
            <Text size="xs" fw={600} tt="uppercase" c="dimmed">{t('Çıktı')}</Text>
            <FieldRow>
              <Select {...required('Ürün', !!itemId)} placeholder={t('Ürün seçin')} searchable value={itemId} onChange={setItemId}
                data={items.data?.items.map((i) => ({ value: i.id, label: `${i.name} (${i.code})` })) ?? []} />
              <NumberInput {...required(outUom ? t('Miktar ({uom})', { uom: outUom }) : t('Miktar'), outQtyValid)} min={0} decimalScale={3} hideControls value={outQty}
                onChange={(v) => setOutQty(typeof v === 'number' ? v : '')} />
            </FieldRow>
            <TextInput label={t('Çıktı Lot No (isteğe bağlı)')} placeholder={t('Boşsa otomatik (YIL-YYYY-NNN)')} maxLength={40} value={lotNo} onChange={(e) => setLotNo(e.currentTarget.value)} />
            <TextInput label={t('Not (isteğe bağlı)')} maxLength={400} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
          </div>
        </div>
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" loading={create.isPending} disabled={!valid} onClick={() => create.mutate()}>{t('Kaydet')}</Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
