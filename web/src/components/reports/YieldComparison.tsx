import { Alert, Group, Select, Stack } from '@mantine/core'
import { Fragment } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiGet, type YieldComparisonReport, type YieldComparisonRow } from '../../lib/api'
import { pct } from '../../lib/format'
import { ANIMAL_TYPE_OPTIONS, animalTypeLabel } from '../../lib/messages'
import { LotLink } from '../LotLink'
import { StatCard, StatGrid } from '../Page'
import { DateRange, ItemSelect, ReportTable, SupplierSelect, useFilters, type Column } from './ReportTable'
import { useI18n } from '../../lib/i18n'

const COLUMNS: Column<YieldComparisonRow>[] = [
  { label: 'Emir', get: (r) => r.order_no, to: (r) => `/parcalama/${r.cutting_order_id}` },
  { label: 'Tarih', get: (r) => r.cut_at, kind: 'date' },
  { label: 'Hayvan türü', get: (r) => animalTypeLabel(r.animal_type) },
  { label: 'Giriş ürünü', get: (r) => r.input_item_code },
  {
    label: 'Giriş lotları',
    get: (r) => r.input_lot_nos.join(', '),
    render: (r) => r.input_lot_nos.length
      ? <>{r.input_lot_nos.map((no, i) => <Fragment key={no}>{i > 0 && ', '}<LotLink lotNo={no} /></Fragment>)}</>
      : '—',
  },
  { label: 'Tedarikçi', get: (r) => r.supplier_names.join(', ') },
  { label: 'Giriş', get: (r) => r.input_weight_kg, kind: 'kg' },
  { label: 'Satılabilir', get: (r) => r.sellable_kg, kind: 'kg' },
  { label: 'Fire', get: (r) => r.fire_kg, kind: 'kg' },
  { label: 'Verim', get: (r) => r.yield_pct, kind: 'pct' },
  { label: 'Fire oranı', get: (r) => r.fire_pct, kind: 'pct' },
  { label: 'Ortalamadan fark', get: (r) => r.diff_from_avg_pct, kind: 'pct' },
]

export default function YieldComparison() {
  const { t } = useI18n()
  const animalTypeOptions = ANIMAL_TYPE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))
  const filters = useFilters()
  const q = useQuery({
    queryKey: ['reports', 'yield-comparison', filters.params],
    queryFn: () => apiGet<YieldComparisonReport>('/reports/yield-comparison', filters.params),
  })
  const s = q.data?.summary
  return (
    <Stack>
      <Group align="flex-end" className="no-print">
        <DateRange filters={filters} />
        <Select label={t('Hayvan türü')} w={180} placeholder={t('Tümü')} data={animalTypeOptions} {...filters.select('animal_type')} />
        <ItemSelect label={t('Giriş ürünü')} itemType="raw" {...filters.select('item_id')} />
        <SupplierSelect label={t('Tedarikçi')} {...filters.select('supplier_id')} />
      </Group>
      {q.error && <Alert color="red">{q.error.message}</Alert>}
      <StatGrid>
        <StatCard label={t('Kapanmış emir')} value={s?.order_count ?? '—'} />
        <StatCard label={t('Ortalama verim')} value={pct(s?.avg_yield_pct)} />
        <StatCard label={t('En düşük / en yüksek')} value={`${pct(s?.min_yield_pct)} / ${pct(s?.max_yield_pct)}`} />
        <StatCard label={t('Ortalama fire')} value={pct(s?.avg_fire_pct)} />
      </StatGrid>
      <ReportTable title={t('Verim Karşılaştırması')} filename="verim-karsilastirmasi" columns={COLUMNS}
        rows={q.data?.items ?? []} rowKey={(r) => r.cutting_order_id} loading={q.isLoading} />
    </Stack>
  )
}
