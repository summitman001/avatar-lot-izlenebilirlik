import { Alert, Group, Select, Stack } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { apiGet, type ProductionCostRow, type ProductionCostsReport, type ProductionOrderStatus } from '../../lib/api'
import { money, qty } from '../../lib/format'
import { STATUS } from '../../pages/ProductionOrders'
import { LotLink } from '../LotLink'
import { StatCard, StatGrid } from '../Page'
import { DateRange, ItemSelect, ReportTable, SupplierSelect, useFilters, type Column } from './ReportTable'

const COLUMNS: Column<ProductionCostRow>[] = [
  { label: 'Emir', get: (r) => r.order_no, to: (r) => `/dis-uretim/${r.production_order_id}` },
  { label: 'Durum', get: (r) => STATUS[r.status]?.label ?? r.status },
  { label: 'Ürün', get: (r) => r.product_name },
  { label: 'Üretici', get: (r) => r.producer_name },
  { label: 'Çıktı lotu', get: (r) => r.output_lot_no, render: (r) => r.output_lot_no ? <LotLink lotNo={r.output_lot_no} /> : '—' },
  { label: 'Teslim (adet)', get: (r) => r.received_qty, kind: 'qty' },
  { label: 'Girdi', get: (r) => r.input_kg_total, kind: 'kg' },
  { label: 'Çıktı', get: (r) => r.output_kg, kind: 'kg' },
  { label: 'Verim', get: (r) => r.yield_input_pct, kind: 'pct' },
  { label: 'Malzeme', get: (r) => r.material_cost, kind: 'money' },
  { label: 'Hizmet', get: (r) => r.service_cost, kind: 'money' },
  { label: 'Üretici giderleri', get: (r) => r.producer_expense_total, kind: 'money' },
  { label: 'Üretim maliyeti', get: (r) => r.herstellkosten_total, kind: 'money' },
  { label: 'Üretim / paket', get: (r) => r.herstellkosten_display, kind: 'money' },
  { label: 'Genel giderler', get: (r) => r.overhead_total, kind: 'money' },
  { label: 'Genel / paket', get: (r) => r.overhead_display, kind: 'money' },
  { label: 'Tam maliyet', get: (r) => r.selbstkosten_total, kind: 'money' },
  { label: 'Tam / paket', get: (r) => r.selbstkosten_display, kind: 'money' },
]

const STATUS_OPTIONS = (Object.keys(STATUS) as ProductionOrderStatus[]).map((s) => ({ value: s, label: STATUS[s].label }))

export default function ProductionCosts() {
  const filters = useFilters()
  const q = useQuery({
    queryKey: ['reports', 'production-costs', filters.params],
    queryFn: () => apiGet<ProductionCostsReport>('/reports/production-costs', filters.params),
  })
  const s = q.data?.summary
  return (
    <Stack>
      <Group align="flex-end" className="no-print">
        <DateRange filters={filters} />
        <ItemSelect label="Ürün" itemType="finished" {...filters.select('product_item_id')} />
        <SupplierSelect label="Üretici" supplierType="external_producer" {...filters.select('producer_supplier_id')} />
        <Select label="Durum" w={170} placeholder="Tümü" data={STATUS_OPTIONS} {...filters.select('status')} />
      </Group>
      {q.error && <Alert color="red">{q.error.message}</Alert>}
      <StatGrid>
        <StatCard label="Emir" value={s?.order_count ?? '—'} sub={`Teslim ${qty(s?.total_received_qty, 'adet')}`} />
        <StatCard label="Malzeme" value={money(s?.total_material_cost)} sub={`Üretici giderleri ${money(s?.total_producer_cost)}`} />
        <StatCard label="Üretim maliyeti" value={money(s?.total_herstellkosten)} sub="Stok değerine giren" />
        <StatCard label="Tam maliyet" value={money(s?.total_selbstkosten)} sub={`Genel giderler ${money(s?.total_overhead)}`} />
      </StatGrid>
      <ReportTable title="Üretim ve Tam Maliyet" filename="uretim-tam-maliyet" columns={COLUMNS}
        rows={q.data?.items ?? []} rowKey={(r) => r.production_order_id} loading={q.isLoading} />
    </Stack>
  )
}
