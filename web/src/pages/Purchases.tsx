import {
  ActionIcon, Alert, Badge, Button, Group, Modal, NumberInput, Select, SimpleGrid, Stack, Text,
  TextInput, Tooltip,
} from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { NewItemModal } from '../components/NewItemModal'
import { FilterChips, PageHeader, SUMMARY_LIMIT } from '../components/Page'
import {
  ApiError, apiGet, apiPost, type CreatePurchaseReceiptRequest, type Item, type List,
  type LotNoSuggestion, type PurchaseReceiptListItem, type Supplier, type Warehouse,
} from '../lib/api'
import { money } from '../lib/format'
import { t as tr, useI18n } from '../lib/i18n'
import { sumLineTotals } from '../lib/animalIntake'
import { ModalFoot, RequiredLabel, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : tr('Bilinmeyen hata')
}

export default function Purchases() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [onlyMismatch, setOnlyMismatch] = useState<string | null>(null)
  const [opened, { open, close }] = useDisclosure(false)

  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => apiGet<List<Supplier>>('/suppliers') })
  const { data, isLoading, error } = useQuery({
    queryKey: ['purchase-receipts', supplierId, onlyMismatch],
    queryFn: () =>
      apiGet<List<PurchaseReceiptListItem>>('/purchase-receipts', {
        supplier_id: supplierId ?? undefined,
        has_mismatch: onlyMismatch ?? undefined,
      }),
    refetchInterval: 10_000,
  })
  const all = useQuery({
    queryKey: ['purchase-receipts', 'summary'],
    queryFn: () => apiGet<List<PurchaseReceiptListItem>>('/purchase-receipts', { limit: String(SUMMARY_LIMIT) }),
    refetchInterval: 10_000,
  })
  const receipts = all.data?.items
  const mismatches = receipts?.filter((r) => r.has_mismatch).length

  return (
    <>
      <PageHeader eyebrow="Tedarikçiden gelen hammadde ve malzeme belgeleri" title="Alışlar"
        actions={<Button leftSection={<IconPlus size={16} />} onClick={open}>{t('Yeni Alış')}</Button>} />
      <Group justify="space-between" mb="md">
        <FilterChips value={onlyMismatch} onChange={setOnlyMismatch} allCount={receipts?.length}
          options={[
            { value: 'true', label: 'Uyuşmazlıklı', count: mismatches, color: 'red' },
            { value: 'false', label: 'Uyuşmazlıksız', count: receipts && receipts.length - (mismatches ?? 0), color: 'brand' },
          ]} />
        <Select radius="xl" w={240} placeholder={t('Tedarikçi')} clearable searchable
          data={suppliers.data?.items.map((s) => ({ value: s.id, label: s.name })) ?? []}
          value={supplierId} onChange={setSupplierId} />
      </Group>
      {error && <Alert color="red">{err(error)}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Belge No</Table.Th>
              <Table.Th>Tarih</Table.Th>
              <Table.Th>Tedarikçi</Table.Th>
              <Table.Th>Fatura No</Table.Th>
              <Table.Th ta="right">Satır</Table.Th>
              <Table.Th ta="right">Toplam Tutar</Table.Th>
              <Table.Th>Durum</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.items.map((r) => (
              <Table.Tr key={r.id} onClick={() => navigate(`/alislar/${r.id}`)} style={{ cursor: 'pointer' }}>
                <Table.Td>{r.doc_no}</Table.Td>
                <Table.Td>{r.received_at}</Table.Td>
                <Table.Td>{r.supplier_name}</Table.Td>
                <Table.Td>{r.invoice_no ?? '—'}</Table.Td>
                <Table.Td ta="right">{r.line_count}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{money(r.total_amount)}</Table.Td>
                <Table.Td>
                  {r.has_mismatch && (
                    <Tooltip label={t('En az bir satırda hesaplanan tutar beyan edilenden farklı')}>
                      <Badge color="red" variant="filled">{t('Tutar uyuşmazlığı')}</Badge>
                    </Tooltip>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <NewReceiptModal opened={opened} onClose={close} />
    </>
  )
}

interface LineForm {
  key: number
  lotNo: string
  /** lot no sunucunun önerisi mi (kullanıcı yazınca false; ürün değişince öneri temizlenir) */
  lotSuggested: boolean
  itemId: string | null
  warehouseId: string | null
  qty: number | ''
  unitPrice: number | ''
  declaredLineTotal: number | ''
}

let nextKey = 1

// "LAMM-2026-0007" -> "LAMM-2026-0008" (hane sayısı korunur).
const bumpLotNo = (no: string) => no.replace(/\d+$/, (n) => String(Number(n) + 1).padStart(n.length, '0'))
function emptyLine(): LineForm {
  return { key: nextKey++, lotNo: '', lotSuggested: false, itemId: null, warehouseId: null, qty: '', unitPrice: '', declaredLineTotal: '' }
}

function NewReceiptModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [invoiceNo, setInvoiceNo] = useState('')
  const [docNo, setDocNo] = useState('')
  const [receivedAt, setReceivedAt] = useState(() => new Date().toISOString().slice(0, 10))
  const [lines, setLines] = useState<LineForm[]>([emptyLine()])
  const [formError, setFormError] = useState<string | null>(null)
  const [newItemForLine, setNewItemForLine] = useState<number | null>(null)

  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => apiGet<List<Supplier>>('/suppliers') })
  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => apiGet<List<Item>>('/items', { is_active: 'true' }) })
  const warehouses = useQuery({ queryKey: ['warehouses'], queryFn: () => apiGet<List<Warehouse>>('/warehouses') })

  const reset = () => {
    setSupplierId(null); setInvoiceNo(''); setDocNo(''); setLines([emptyLine()]); setFormError(null)
  }

  const create = useMutation({
    mutationFn: () => {
      const body: CreatePurchaseReceiptRequest = {
        supplier_id: supplierId!,
        doc_no: docNo || undefined,
        invoice_no: invoiceNo || undefined,
        received_at: receivedAt,
        lines: lines.map((l) => ({
          lot_no: l.lotNo,
          item_id: l.itemId!,
          warehouse_id: l.warehouseId!,
          qty: String(l.qty),
          unit_price: String(l.unitPrice),
          declared_line_total: l.declaredLineTotal === '' ? undefined : String(l.declaredLineTotal),
        })),
      }
      return apiPost('/purchase-receipts', body)
    },
    onSuccess: (receipt) => {
      qc.invalidateQueries({ queryKey: ['purchase-receipts'] })
      reset()
      onClose()
      navigate(`/alislar/${(receipt as { id: string }).id}`)
    },
    onError: (e) => setFormError(err(e)),
  })

  const itemOptions = items.data?.items.map((i) => ({ value: i.id, label: `${i.name} (${i.code})` })) ?? []
  const warehouseOptions = warehouses.data?.items.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })) ?? []
  const uomOf = (itemId: string | null) => items.data?.items.find((i) => i.id === itemId)?.base_uom

  const linesValid = lines.length > 0 && lines.every((l) => l.lotNo && l.itemId && l.warehouseId && Number(l.qty) > 0 && l.unitPrice !== '')
  const canSubmit = !!supplierId && !!receivedAt && linesValid

  const updateLine = (key: number, patch: Partial<LineForm>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  // Lot takipli ürün seçilince sıradaki lot no önerilir (sunucu sayaç tüketmez). Elle yazılan no ezilmez.
  // Aynı fişte aynı no ikinci kez önerilecekse sayı artırılır; lot no kayıtta benzersiz olmalı.
  const pickItem = async (key: number, itemId: string | null, item = items.data?.items.find((i) => i.id === itemId)) => {
    setLines((ls) => ls.map((l) => (l.key !== key ? l
      : l.lotSuggested ? { ...l, itemId, lotNo: '', lotSuggested: false } : { ...l, itemId })))
    if (!item?.lot_tracked) return
    let s: LotNoSuggestion
    try {
      s = await apiGet<LotNoSuggestion>('/lots/suggest-no', { item_id: item.id })
    } catch {
      return // öneri alınamazsa kullanıcı elle yazar; lot no zaten zorunlu alan
    }
    setLines((ls) => ls.map((l) => {
      if (l.key !== key || l.itemId !== item.id || (l.lotNo && !l.lotSuggested)) return l
      const taken = new Set(ls.filter((x) => x.key !== key).map((x) => x.lotNo))
      let no = s.lot_no
      while (taken.has(no) && /\d$/.test(no)) no = bumpLotNo(no)
      return { ...l, lotNo: no, lotSuggested: true }
    }))
  }

  return (
    <Modal opened={opened} onClose={() => { reset(); onClose() }} title={t('Yeni Alış')} size={1120}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm">
          <Select
            {...required('Tedarikçi', !!supplierId)}
            placeholder={t('Tedarikçi seçin')}
            searchable
            data={suppliers.data?.items.map((s) => ({ value: s.id, label: s.name })) ?? []}
            value={supplierId}
            onChange={setSupplierId}
          />
          <TextInput type="date" {...required('Tarih', !!receivedAt)} value={receivedAt} onChange={(e) => setReceivedAt(e.currentTarget.value)} />
          <TextInput label={t('Fatura No (isteğe bağlı)')} value={invoiceNo} onChange={(e) => setInvoiceNo(e.currentTarget.value)} />
          <TextInput label={t('Belge No (isteğe bağlı)')} placeholder={t('Boşsa otomatik (AF-YYYY-NNN)')} value={docNo} onChange={(e) => setDocNo(e.currentTarget.value)} />
        </SimpleGrid>

        <Text size="sm" fw={500}><RequiredLabel label="Satırlar" filled={linesValid} /></Text>
        <Table.ScrollContainer minWidth={980} type="native">
          <Table filterable={false}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Lot No</Table.Th>
                <Table.Th>Ürün</Table.Th>
                <Table.Th>Depo</Table.Th>
                <Table.Th ta="right">Miktar</Table.Th>
                <Table.Th ta="right">Birim Fiyat</Table.Th>
                <Table.Th ta="right">Beyan edilen tutar</Table.Th>
                <Table.Th></Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lines.map((l) => (
                <Table.Tr key={l.key}>
                  <Table.Td>
                    <TextInput placeholder={t('Ürünle önerilir')} value={l.lotNo} onChange={(e) => updateLine(l.key, { lotNo: e.currentTarget.value, lotSuggested: false })} w={150} />
                  </Table.Td>
                  <Table.Td>
                    <Select placeholder={t('Ürün')} searchable data={itemOptions} value={l.itemId} onChange={(v) => pickItem(l.key, v)} w={190}
                      nothingFoundMessage={t('Bu ürün kayıtlı değil, + Yeni ürün ile ekleyin')} />
                    <Button variant="subtle" size="compact-xs" onClick={() => setNewItemForLine(l.key)}>{t('+ Yeni ürün')}</Button>
                  </Table.Td>
                  <Table.Td>
                    <Select placeholder={t('Depo')} data={warehouseOptions} value={l.warehouseId} onChange={(v) => updateLine(l.key, { warehouseId: v })} w={150} />
                  </Table.Td>
                  <Table.Td>
                    <NumberInput min={0} decimalScale={3} value={l.qty} onChange={(v) => updateLine(l.key, { qty: v as number })} w={130} ml="auto" hideControls
                      rightSection={<Text size="xs" c="dimmed">{uomOf(l.itemId) ? t(uomOf(l.itemId)!) : ''}</Text>} rightSectionPointerEvents="none" />
                  </Table.Td>
                  <Table.Td>
                    <NumberInput min={0} decimalScale={4} value={l.unitPrice} onChange={(v) => updateLine(l.key, { unitPrice: v as number })} w={140} ml="auto" hideControls
                      rightSection={<Text size="xs" c="dimmed">€/{uomOf(l.itemId) ? t(uomOf(l.itemId)!) : t('birim')}</Text>} rightSectionWidth={56} rightSectionPointerEvents="none" />
                  </Table.Td>
                  <Table.Td>
                    <NumberInput min={0} decimalScale={4} placeholder={t('İsteğe bağlı')} value={l.declaredLineTotal} onChange={(v) => updateLine(l.key, { declaredLineTotal: v as number })} w={120} ml="auto" hideControls />
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon color="red" variant="subtle" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                      ✕
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        <NewItemModal opened={newItemForLine !== null} onClose={() => setNewItemForLine(null)}
          onCreated={(it) => { if (newItemForLine !== null) pickItem(newItemForLine, it.id, it) }} />
        <Button size="compact-sm" variant="subtle" style={{ alignSelf: 'flex-start' }} leftSection={<IconPlus size={14} />} onClick={() => setLines((ls) => [...ls, emptyLine()])}>
          {t('Satır Ekle')}
        </Button>

        <ModalFoot summary={t('Toplam alış: {amount}', { amount: money(sumLineTotals(lines)) })}>
          <Button onClick={() => { reset(); onClose() }}>{t('Vazgeç')}</Button>
          <Button variant="filled" loading={create.isPending} disabled={!canSubmit} onClick={() => create.mutate()}>
            {t('Oluştur')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
