// Rapor sekmelerinin ortak parçaları: sütunlar bir kez tanımlanır, aynı tanım hem tabloyu hem CSV'yi üretir.
import { Anchor, Button, Card, Group, Select, Text, TextInput, type SelectProps } from '@mantine/core'
import { Table } from '../Table'
import { useDebouncedValue } from '@mantine/hooks'
import { IconDownload, IconPrinter } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useState, type ChangeEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { apiGet, type Item, type List, type Supplier, type Warehouse } from '../../lib/api'
import { csvNumber, csvText, downloadCsv, toCsv, type CsvCell } from '../../lib/csv'
import { money, pct, qty, unitCost } from '../../lib/format'
import HerdLoader from '../HerdLoader'

export type ColumnKind = 'text' | 'date' | 'money' | 'unit' | 'kg' | 'qty' | 'pct'
export interface Column<T> {
  label: string
  get: (row: T) => CsvCell
  kind?: ColumnKind
  to?: (row: T) => string
  render?: (row: T) => ReactNode
}

// "2026-12-19" saat dilimine çevrilmeden yazılır; zaman damgası yerel güne göre gösterilir.
const showDate = (v: string) => (v.length > 10 ? new Date(v).toLocaleDateString('tr-TR') : v.split('-').reverse().join('.'))
const DISPLAY: Record<ColumnKind, (v: CsvCell) => string> = {
  text: (v) => (v == null || v === '' ? '—' : String(v)),
  date: (v) => (v ? showDate(String(v)) : '—'),
  money, unit: unitCost, kg: (v) => qty(v, 'kg'), qty: (v) => qty(v), pct,
}
const csvCell = (kind: ColumnKind, v: CsvCell) =>
  kind === 'text' ? csvText(v) : kind === 'date' ? (v ? showDate(String(v)) : '') : csvNumber(v)
const NUMERIC = (kind: ColumnKind) => kind !== 'text' && kind !== 'date'
// CSV'de sayılar birimsiz yazılır; birim başlığa taşınır.
const CSV_UNIT: Partial<Record<ColumnKind, string>> = { money: ' (€)', unit: ' (€)', kg: ' (kg)', pct: ' (%)' }

export function ReportTable<T>({ title, filename, columns, rows, rowKey, loading }: {
  title: string; filename: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; loading?: boolean
}) {
  const exportCsv = () => downloadCsv(`${filename}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([
    columns.map((c) => csvText(c.label + (CSV_UNIT[c.kind ?? 'text'] ?? ''))),
    ...rows.map((r) => columns.map((c) => csvCell(c.kind ?? 'text', c.get(r)))),
  ]))
  return (
    <Card withBorder className="report-table">
      <Group justify="space-between" mb="sm">
        <Text fw={600}>{title} <Text span c="dimmed" size="sm">({rows.length} kayıt)</Text></Text>
        <Group gap="xs" className="no-print">
          <Button size="xs" leftSection={<IconDownload size={14} />} disabled={!rows.length} onClick={exportCsv}>
            CSV indir
          </Button>
          <Button size="xs" leftSection={<IconPrinter size={14} />} onClick={() => window.print()}>Yazdır</Button>
        </Group>
      </Group>
      {loading ? <HerdLoader compact /> : (
        <Table.ScrollContainer minWidth={columns.length * 95} type="native">
          <Table fz="sm" striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                {columns.map((c) => <Table.Th key={c.label} ta={NUMERIC(c.kind ?? 'text') ? 'right' : undefined}>{c.label}</Table.Th>)}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r) => (
                <Table.Tr key={rowKey(r)}>
                  {columns.map((c) => {
                    const kind = c.kind ?? 'text'
                    const text = DISPLAY[kind](c.get(r))
                    return (
                      <Table.Td key={c.label} ta={NUMERIC(kind) ? 'right' : undefined} style={{ whiteSpace: 'nowrap' }}>
                        {c.render ? c.render(r) : c.to ? <Anchor component={Link} to={c.to(r)} size="sm">{text}</Anchor> : text}
                      </Table.Td>
                    )
                  })}
                </Table.Tr>
              ))}
              {rows.length === 0 && (
                <Table.Tr><Table.Td colSpan={columns.length}><Text c="dimmed" size="sm">Bu filtrelerle kayıt yok</Text></Table.Td></Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Card>
  )
}

// Filtreler doğrudan sorgu parametresi olarak gider (boşlar gönderilmez); yazarken her harfte istek atılmasın diye gecikmeli.
export function useFilters() {
  const [f, setF] = useState<Record<string, string>>({})
  const [params] = useDebouncedValue(f, 300)
  const set = (k: string, v: string | null) => setF((s) => ({ ...s, [k]: v ?? '' }))
  return {
    params,
    text: (k: string) => ({ value: f[k] ?? '', onChange: (e: ChangeEvent<HTMLInputElement>) => set(k, e.currentTarget.value) }),
    select: (k: string) => ({ value: f[k] || null, onChange: (v: string | null) => set(k, v), clearable: true }),
  }
}

export function DateRange({ filters }: { filters: ReturnType<typeof useFilters> }) {
  return (
    <>
      <TextInput type="date" label="Başlangıç" w={160} {...filters.text('from')} />
      <TextInput type="date" label="Bitiş" w={160} {...filters.text('to')} />
    </>
  )
}

export function SupplierSelect({ supplierType, ...props }: { supplierType?: string } & SelectProps) {
  const q = useQuery({
    queryKey: ['suppliers', supplierType ?? 'all'],
    queryFn: () => apiGet<List<Supplier>>('/suppliers', { supplier_type: supplierType }),
  })
  return <Select w={220} searchable placeholder="Tümü" data={q.data?.items.map((s) => ({ value: s.id, label: s.name })) ?? []} {...props} />
}

export function ItemSelect({ itemType, ...props }: { itemType: Item['item_type'] } & SelectProps) {
  const q = useQuery({
    queryKey: ['items', 'type', itemType],
    queryFn: () => apiGet<List<Item>>('/items', { item_type: itemType, is_active: 'true' }),
  })
  return <Select w={240} searchable placeholder="Tümü" data={q.data?.items.map((i) => ({ value: i.id, label: `${i.code} — ${i.name}` })) ?? []} {...props} />
}

export function WarehouseSelect(props: SelectProps) {
  const q = useQuery({ queryKey: ['warehouses'], queryFn: () => apiGet<List<Warehouse>>('/warehouses') })
  return <Select w={200} placeholder="Tümü" data={q.data?.items.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` })) ?? []} {...props} />
}
