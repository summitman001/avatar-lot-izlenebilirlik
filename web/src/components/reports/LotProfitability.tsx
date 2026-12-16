import { Alert, Group, Select, Stack, TextInput } from '@mantine/core'
import { Fragment } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiGet, type LotProfitabilityReport, type LotProfitabilityRow } from '../../lib/api'
import { money, pct, qty } from '../../lib/format'
import { ALLOCATION_METHOD_LABEL, ANIMAL_TYPE_OPTIONS, animalTypeLabel } from '../../lib/messages'
import { LotLink } from '../LotLink'
import { StatCard, StatGrid } from '../Page'
import { DateRange, ReportTable, SupplierSelect, useFilters, type Column } from './ReportTable'

const COLUMNS: Column<LotProfitabilityRow>[] = [
  { label: 'Emir', get: (r) => r.order_no, to: (r) => `/parcalama/${r.cutting_order_id}` },
  { label: 'Tarih', get: (r) => r.cut_at, kind: 'date' },
  { label: 'Hayvan türü', get: (r) => animalTypeLabel(r.animal_type) },
  {
    label: 'Giriş lotları',
    get: (r) => r.input_lot_nos.join(', '),
    render: (r) => r.input_lot_nos.length
      ? <>{r.input_lot_nos.map((no, i) => <Fragment key={no}>{i > 0 && ', '}<LotLink lotNo={no} /></Fragment>)}</>
      : '—',
  },
  { label: 'Tedarikçi', get: (r) => r.supplier_names.join(', ') },
  { label: 'Dağıtım', get: (r) => ALLOCATION_METHOD_LABEL[r.allocation_method] ?? r.allocation_method },
  { label: 'Giriş', get: (r) => r.input_weight_kg, kind: 'kg' },
  { label: 'Satılabilir', get: (r) => r.sellable_kg, kind: 'kg' },
  { label: 'Fire', get: (r) => r.fire_kg, kind: 'kg' },
  { label: 'Verim', get: (r) => r.yield_pct, kind: 'pct' },
  { label: 'Alış maliyeti', get: (r) => r.purchase_cost, kind: 'money' },
  { label: 'Satış değeri', get: (r) => r.total_sale_value, kind: 'money' },
  { label: 'Brüt kâr', get: (r) => r.gross_profit, kind: 'money' },
  { label: 'Kâr oranı', get: (r) => r.markup_pct, kind: 'pct' },
  { label: 'Marj', get: (r) => r.margin_pct, kind: 'pct' },
  { label: 'Satılabilir €/kg', get: (r) => r.effective_sellable_unit_cost, kind: 'unit' },
]

// Yalnız kapanmış parçalama emirleri (sunucu süzer).
export default function LotProfitability() {
  const filters = useFilters()
  const q = useQuery({
    queryKey: ['reports', 'lot-profitability', filters.params],
    queryFn: () => apiGet<LotProfitabilityReport>('/reports/lot-profitability', filters.params),
  })
  const s = q.data?.summary
  return (
    <Stack>
      <Group align="flex-end" className="no-print">
        <DateRange filters={filters} />
        <Select label="Hayvan türü" w={180} placeholder="Tümü" data={ANIMAL_TYPE_OPTIONS} {...filters.select('animal_type')} />
        <SupplierSelect label="Tedarikçi" {...filters.select('supplier_id')} />
        <TextInput label="Ara" placeholder="Emir veya lot no" w={200} {...filters.text('q')} />
      </Group>
      {q.error && <Alert color="red">{q.error.message}</Alert>}
      <StatGrid>
        <StatCard label="Kapanmış emir" value={s?.order_count ?? '—'} />
        <StatCard label="Toplam giriş" value={qty(s?.total_input_kg, 'kg')} sub={`Satılabilir ${qty(s?.total_sellable_kg, 'kg')}`} />
        <StatCard label="Ortalama verim" value={pct(s?.avg_yield_pct)} />
        <StatCard label="Alış maliyeti" value={money(s?.total_purchase_cost)} />
        <StatCard label="Satış değeri" value={money(s?.total_sale_value)} />
        <StatCard label="Brüt kâr" value={money(s?.total_gross_profit)} />
        <StatCard label="Ortalama kâr oranı" value={pct(s?.avg_markup_pct)} />
      </StatGrid>
      <ReportTable title="Parti Kârlılığı" filename="parti-karliligi" columns={COLUMNS}
        rows={q.data?.items ?? []} rowKey={(r) => r.cutting_order_id} loading={q.isLoading} />
    </Stack>
  )
}
