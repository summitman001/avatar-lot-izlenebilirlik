import { ActionIcon, Alert, Badge, Button, Checkbox, Group, Modal, NumberInput, Select, Stack, Text } from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FilterChips, PageHeader, SUMMARY_LIMIT } from '../components/Page'
import { ApiError, apiGet, apiPost, type Customer, type Item, type List, type Lot, type SalesOrder, type Warehouse } from '../lib/api'
import { money, qty } from '../lib/format'
import { sumLineTotals } from '../lib/animalIntake'
import { FieldRow, ModalFoot, RequiredLabel, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

export default function SalesOrders() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { data, isLoading, error } = useQuery({
    queryKey: ['sales-orders'],
    queryFn: () => apiGet<List<SalesOrder>>('/sales-orders', { limit: String(SUMMARY_LIMIT) }),
    refetchInterval: 10_000,
  })
  const [opened, { open, close }] = useDisclosure(false)
  const [filter, setFilter] = useState<string | null>(null)
  const orders = data?.items
  const violations = orders?.filter((o) => o.has_violation).length
  const rows = orders?.filter((o) => filter !== 'violation' || o.has_violation) ?? []

  return (
    <>
      <PageHeader eyebrow={t('Kim aldı, ne satıldı, hangi lottan sevk edildi')} title={t('Satış / Sevkiyat')}
        actions={<Button leftSection={<IconPlus size={16} />} onClick={open}>{t('Yeni Satış')}</Button>} />
      <Group mb="md">
        <FilterChips value={filter} onChange={setFilter} allCount={orders?.length}
          options={[{ value: 'violation', label: t('İhlalli'), count: violations, color: 'red' }]} />
      </Group>
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Sipariş No')}</Table.Th>
              <Table.Th>{t('Müşteri')}</Table.Th>
              <Table.Th>{t('Tarih')}</Table.Th>
              <Table.Th ta="right">{t('Tutar')}</Table.Th>
              <Table.Th>{t('Durum')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((o) => (
              <Table.Tr key={o.id} onClick={() => navigate(`/satis-sevkiyat/${o.id}`)} style={{ cursor: 'pointer' }}>
                <Table.Td>{o.order_no}</Table.Td>
                <Table.Td>{o.customer_name}</Table.Td>
                <Table.Td>{new Date(o.sold_at).toLocaleString(locale)}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{money(o.total_amount)}</Table.Td>
                <Table.Td>{o.has_violation && <Badge color="red" variant="filled">{t('İhlal')}</Badge>}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <NewSaleModal opened={opened} onClose={close} />
    </>
  )
}

// Mamulün yanında parçalamadan çıkan et parçaları ve yan ürünler de satılır.
const SALEABLE = new Set<Item['item_type']>(['finished', 'cut_part', 'by_product'])

interface DraftLine {
  itemId: string
  lotId: string
  qty: number | ''
  unitPrice: number | ''
}

function NewSaleModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [warehouseId, setWarehouseId] = useState<string | null>(null)
  const [createShipment, setCreateShipment] = useState(true)
  const [lines, setLines] = useState<DraftLine[]>([{ itemId: '', lotId: '', qty: '', unitPrice: '' }])
  const [formError, setFormError] = useState<string | null>(null)

  const customers = useQuery({ queryKey: ['customers'], queryFn: () => apiGet<List<Customer>>('/customers') })
  const warehouses = useQuery({ queryKey: ['warehouses', 'internal'], queryFn: () => apiGet<List<Warehouse>>('/warehouses', { warehouse_type: 'internal' }) })
  const items = useQuery({ queryKey: ['items', 'summary'], queryFn: () => apiGet<List<Item>>('/items', { limit: String(SUMMARY_LIMIT) }) })
  const activeLots = useQuery({
    queryKey: ['lots', 'active-for-sale'],
    queryFn: () => apiGet<List<Lot>>('/lots', { status: 'active', limit: String(SUMMARY_LIMIT) }),
  })

  const create = useMutation({
    mutationFn: () =>
      apiPost<SalesOrder>('/sales-orders', {
        customer_id: customerId,
        warehouse_id: warehouseId,
        sold_at: new Date().toISOString(),
        create_shipment: createShipment,
        lines: lines
          .filter((l) => l.itemId && l.lotId && l.qty !== '' && l.unitPrice !== '')
          .map((l) => ({ item_id: l.itemId, lot_id: l.lotId, qty: String(l.qty), unit_price: String(l.unitPrice) })),
      }),
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: ['sales-orders'] })
      onClose()
      navigate(`/satis-sevkiyat/${order.id}`)
    },
    onError: (e) => setFormError(err(e)),
  })

  const itemOptions = (items.data?.items ?? [])
    .filter((i) => i.is_active && SALEABLE.has(i.item_type))
    .map((i) => ({ value: i.id, label: `${i.name} (${i.code})` }))
  const lotsForItem = (itemId: string) =>
    (activeLots.data?.items ?? []).filter((l) => l.item_id === itemId).map((l) => ({
      value: l.id, label: t('{lotNo} ({qty} mevcut)', { lotNo: l.lot_no, qty: qty(l.qty_on_hand ?? '0', l.uom) }),
    }))

  const linesValid = lines.every((l) => l.itemId && l.lotId && Number(l.qty) > 0 && l.unitPrice !== '')
  const canSubmit = !!customerId && !!warehouseId && linesValid

  return (
    <Modal opened={opened} onClose={onClose} title={t('Yeni Satış')} size={960}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        <FieldRow>
          <Select
            {...required(t('Müşteri'), !!customerId)} placeholder={t('Müşteri seçin')} searchable
            data={customers.data?.items.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` })) ?? []}
            value={customerId} onChange={setCustomerId}
          />
          <Select
            {...required(t('Depo'), !!warehouseId)} placeholder={t('Depo seçin')}
            data={warehouses.data?.items.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })) ?? []}
            value={warehouseId} onChange={setWarehouseId}
          />
        </FieldRow>
        <div>
          <Text size="sm" fw={500} mb={4}><RequiredLabel label={t('Satış satırları')} filled={linesValid} /></Text>
          <Stack gap="xs">
            {lines.map((line, idx) => (
              <Group key={idx} gap="xs">
                <Select
                  placeholder={t('Ürün')} data={itemOptions} style={{ flex: '1 1 180px' }} searchable
                  value={line.itemId || null}
                  onChange={(v) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, itemId: v ?? '', lotId: '' } : l)))}
                />
                <Select
                  placeholder={t('Aktif lot')} data={lotsForItem(line.itemId)} style={{ flex: '1 1 180px' }} disabled={!line.itemId} searchable
                  value={line.lotId || null}
                  onChange={(v) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, lotId: v ?? '' } : l)))}
                />
                <NumberInput
                  placeholder={t('Miktar')} min={0} decimalScale={3} w={110} hideControls
                  value={line.qty} onChange={(v) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, qty: v as number } : l)))}
                />
                <NumberInput
                  placeholder={t('Birim fiyat')} min={0} decimalScale={4} w={120} hideControls
                  value={line.unitPrice} onChange={(v) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, unitPrice: v as number } : l)))}
                />
                <ActionIcon color="red" variant="subtle" aria-label={t('Satırı sil')} disabled={lines.length === 1}
                  onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))}>
                  <IconTrash size={16} />
                </ActionIcon>
              </Group>
            ))}
          </Stack>
          <Button mt={4} size="compact-sm" variant="subtle" leftSection={<IconPlus size={14} />}
            onClick={() => setLines((ls) => [...ls, { itemId: '', lotId: '', qty: '', unitPrice: '' }])}>
            {t('Satır ekle')}
          </Button>
        </div>
        <Checkbox label={t('Sevkiyat da oluştur')} checked={createShipment} onChange={(e) => setCreateShipment(e.currentTarget.checked)} />
        <ModalFoot summary={t('Toplam satış: {total}', { total: money(sumLineTotals(lines)) })}>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" loading={create.isPending} disabled={!canSubmit} onClick={() => create.mutate()}>{t('Satışı Oluştur')}</Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
