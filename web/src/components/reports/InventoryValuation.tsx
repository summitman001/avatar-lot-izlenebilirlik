import { Alert, Group, Select, Stack, TextInput } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { apiGet, type InventoryValuationReport, type InventoryValuationRow, type Item } from '../../lib/api'
import { money } from '../../lib/format'
import { TYPE_LABEL } from '../../pages/Products'
import { LOT_STATUS } from '../LotStatus'
import { StatCard, StatGrid } from '../Page'
import { ReportTable, WarehouseSelect, useFilters, type Column } from './ReportTable'

const COLUMNS: Column<InventoryValuationRow>[] = [
  { label: 'Lot', get: (r) => r.lot_no, to: (r) => `/lotlar?q=${encodeURIComponent(r.lot_no)}` },
  { label: 'Ürün kodu', get: (r) => r.item_code },
  { label: 'Ürün', get: (r) => r.item_name },
  { label: 'Tip', get: (r) => TYPE_LABEL[r.item_type] ?? r.item_type },
  { label: 'Depo', get: (r) => r.warehouse_code },
  { label: 'Miktar', get: (r) => r.qty_on_hand, kind: 'qty' },
  { label: 'Birim', get: (r) => r.uom },
  { label: 'Birim maliyet', get: (r) => r.unit_cost, kind: 'unit' },
  { label: 'Değer', get: (r) => r.total_value, kind: 'money' },
  { label: 'SKT', get: (r) => r.expiry_date, kind: 'date' },
  { label: 'Durum', get: (r) => LOT_STATUS[r.status]?.label ?? r.status },
]

const TYPE_OPTIONS = (Object.keys(TYPE_LABEL) as Item['item_type'][]).map((t) => ({ value: t, label: TYPE_LABEL[t] }))

export default function InventoryValuation() {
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
        <TextInput type="date" label="Tarih itibarıyla" description="Boşsa güncel stok" w={170} {...filters.text('as_of')} />
        <WarehouseSelect label="Depo" {...filters.select('warehouse_id')} />
        <Select label="Ürün tipi" w={170} placeholder="Tümü" data={TYPE_OPTIONS} {...filters.select('item_type')} />
      </Group>
      {q.error && <Alert color="red">{q.error.message}</Alert>}
      <StatGrid>
        <StatCard label="Stok değeri" value={money(s?.total_value)}
          sub={asOf ? `${asOf.split('-').reverse().join('.')} itibarıyla` : 'Güncel stok'} />
        <StatCard label="Lot" value={s?.lot_count ?? '—'} />
        {s?.by_item_type.map((t) => (
          <StatCard key={t.item_type} label={TYPE_LABEL[t.item_type] ?? t.item_type} value={money(t.total_value)} sub={`${t.lot_count} lot`} />
        ))}
      </StatGrid>
      <ReportTable title="Ay Sonu Stok Değerleme" filename="stok-degerleme" columns={COLUMNS}
        rows={q.data?.items ?? []} rowKey={(r) => `${r.lot_id}-${r.warehouse_code}`} loading={q.isLoading} />
    </Stack>
  )
}
