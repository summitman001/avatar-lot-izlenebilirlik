import { Alert, Group, Select, Stack, TextInput } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { apiGet, type InventoryValuationReport, type InventoryValuationRow, type Item } from '../../lib/api'
import { money } from '../../lib/format'
import { TYPE_LABEL } from '../../pages/Products'
import { LOT_STATUS } from '../LotStatus'
import { StatCard, StatGrid } from '../Page'
import { ReportTable, WarehouseSelect, useFilters, type Column } from './ReportTable'
import { t, useI18n } from '../../lib/i18n'

const COLUMNS: Column<InventoryValuationRow>[] = [
  { label: 'Lot', get: (r) => r.lot_no, to: (r) => `/lotlar/${r.lot_id}` },
  { label: 'Ürün kodu', get: (r) => r.item_code },
  { label: 'Ürün', get: (r) => r.item_name },
  { label: 'Tip', get: (r) => (TYPE_LABEL[r.item_type] ? t(TYPE_LABEL[r.item_type]) : r.item_type) },
  { label: 'Depo', get: (r) => r.warehouse_code },
  { label: 'Miktar', get: (r) => r.qty_on_hand, kind: 'qty' },
  { label: 'Birim', get: (r) => r.uom },
  { label: 'Birim maliyet', get: (r) => r.unit_cost, kind: 'unit' },
  { label: 'Değer', get: (r) => r.total_value, kind: 'money' },
  { label: 'SKT', get: (r) => r.expiry_date, kind: 'date' },
  { label: 'Durum', get: (r) => (LOT_STATUS[r.status]?.label ? t(LOT_STATUS[r.status].label) : r.status) },
]

export default function InventoryValuation() {
  const { t } = useI18n()
  const typeOptions = (Object.keys(TYPE_LABEL) as Item['item_type'][]).map((k) => ({ value: k, label: t(TYPE_LABEL[k]) }))
  const filters = useFilters()
  const q = useQuery({
    queryKey: ['reports', 'inventory-valuation', filters.params],
    queryFn: () => apiGet<InventoryValuationReport>('/reports/inventory-valuation', filters.params),
  })
  const s = q.data?.summary
  const asOf = q.data?.as_of
  return (
    <Stack>
      <Group align="flex-end" className="no-print">
        <TextInput type="date" label={t('Tarih itibarıyla')} description={t('Boşsa güncel stok')} w={170} {...filters.text('as_of')} />
        <WarehouseSelect label={t('Depo')} {...filters.select('warehouse_id')} />
        <Select label={t('Ürün tipi')} w={170} placeholder={t('Tümü')} data={typeOptions} {...filters.select('item_type')} />
      </Group>
      {q.error && <Alert color="red">{q.error.message}</Alert>}
      <StatGrid>
        <StatCard label={t('Stok değeri')} value={money(s?.total_value)}
          sub={asOf ? t('{date} itibarıyla', { date: asOf.split('-').reverse().join('.') }) : t('Güncel stok')} />
        <StatCard label={t('Lot')} value={s?.lot_count ?? '—'} />
        {s?.by_item_type.map((entry) => (
          <StatCard key={entry.item_type} label={TYPE_LABEL[entry.item_type] ? t(TYPE_LABEL[entry.item_type]) : entry.item_type} value={money(entry.total_value)} sub={t('{count} lot', { count: entry.lot_count })} />
        ))}
      </StatGrid>
      <ReportTable title={t('Ay Sonu Stok Değerleme')} filename="stok-degerleme" columns={COLUMNS}
        rows={q.data?.items ?? []} rowKey={(r) => `${r.lot_id}-${r.warehouse_code}`} loading={q.isLoading} />
    </Stack>
  )
}
