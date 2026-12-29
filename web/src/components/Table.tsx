import {
  Button, Checkbox, Group, Popover, Table as MantineTable, Text, TextInput,
  type TableProps, type TableThProps,
} from '@mantine/core'
import { useMergedRef } from '@mantine/hooks'
import { IconChevronDown, IconX } from '@tabler/icons-react'
import {
  createContext, forwardRef, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState,
} from 'react'
import { getLocale, t, tNode, useI18n } from '../lib/i18n'

const EMPTY_VAL = '(Boş)'

const MONTHS_TR = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
]

export interface DateFilter {
  from: string
  to: string
}

interface MonthOption {
  ym: string
  label: string
  count: number
}

interface ColumnOption {
  value: string
  count: number
}

interface ColumnMeta {
  options: ColumnOption[]
  hasValues: boolean
  hasInputs: boolean
  isDate: boolean
  months: MonthOption[]
}

interface TableFilterContextValue {
  enabled: boolean
  filters: Record<number, string[]>
  dateFilters: Record<number, DateFilter>
  openCol: number | null
  setOpenCol: (col: number | null) => void
  toggleValue: (col: number, value: string) => void
  setDateFilter: (col: number, next: DateFilter | null) => void
  clearCol: (col: number) => void
  clearAll: () => void
  meta: Record<number, ColumnMeta>
}

const TableFilterContext = createContext<TableFilterContextValue | null>(null)

function parseDateKey(text: string): string | null {
  const s = text.trim()
  if (!s) return null
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s,])/)
  if (iso) {
    const [, y, m, d] = iso
    const mn = Number(m)
    const dn = Number(d)
    if (mn >= 1 && mn <= 12 && dn >= 1 && dn <= 31) return `${y}-${m}-${d}`
    return null
  }
  const tr = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:$|[,\s])/)
  if (tr) {
    const [, d, m, y] = tr
    const mn = Number(m)
    const dn = Number(d)
    if (mn >= 1 && mn <= 12 && dn >= 1 && dn <= 31) {
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
    }
  }
  return null
}

function formatDateTr(iso: string): string {
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}.${m}.${y}` : iso
}

function formatMonthTr(ym: string): string {
  const [y, m] = ym.split('-')
  const idx = Number(m) - 1
  return y && idx >= 0 && idx < 12 ? `${t(MONTHS_TR[idx])} ${y}` : ym
}

function monthBounds(ym: string): DateFilter {
  const [y, m] = ym.split('-').map(Number)
  const lastDay = new Date(y, m, 0).getDate()
  return {
    from: `${ym}-01`,
    to: `${ym}-${String(lastDay).padStart(2, '0')}`,
  }
}

function localIsoDate(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatDateRangeLabel(df: DateFilter): string {
  if (df.from && df.to && df.from === df.to) return formatDateTr(df.from)
  if (df.from && df.to) return `${formatDateTr(df.from)} – ${formatDateTr(df.to)}`
  if (df.from) return `${formatDateTr(df.from)} ${t('ve sonrası')}`
  if (df.to) return `${formatDateTr(df.to)} ${t('ve öncesi')}`
  return ''
}

function extractCellLabel(cell: HTMLElement): string {
  const parts: string[] = []
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? '')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    const tag = el.tagName
    if (tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT' || el.getAttribute('aria-hidden') === 'true') {
      return
    }
    if (tag === 'BR') {
      parts.push('\n')
      return
    }
    const isBlock = tag === 'DIV' || tag === 'P' || tag === 'LI' || tag === 'UL' || tag === 'OL'
    if (isBlock) parts.push('\n')
    for (const child of el.childNodes) walk(child)
    if (isBlock) parts.push('\n')
  }
  walk(cell)
  const lines = parts
    .join('')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  return lines[0] ?? ''
}

function isDataRow(tr: HTMLTableRowElement): boolean {
  if (tr.cells.length === 0) return false
  for (const cell of tr.cells) {
    if (cell.colSpan > 1) return false
  }
  return true
}

function rowMatches(
  tr: HTMLTableRowElement,
  filters: Record<number, string[]>,
  dateFilters: Record<number, DateFilter>,
  skipCol?: number,
): boolean {
  for (const [key, selected] of Object.entries(filters)) {
    const col = Number(key)
    if (col === skipCol || selected.length === 0) continue
    const cell = tr.cells[col]
    if (!cell) return false
    const val = extractCellLabel(cell) || EMPTY_VAL
    if (!selected.includes(val)) return false
  }
  for (const [key, df] of Object.entries(dateFilters)) {
    const col = Number(key)
    if (col === skipCol || (!df.from && !df.to)) continue
    const cell = tr.cells[col]
    if (!cell) return false
    const dateKey = parseDateKey(extractCellLabel(cell))
    if (!dateKey) return false
    if (df.from && dateKey < df.from) return false
    if (df.to && dateKey > df.to) return false
  }
  return true
}

function sortOptions(a: ColumnOption, b: ColumnOption): number {
  if (a.value === EMPTY_VAL && b.value !== EMPTY_VAL) return 1
  if (b.value === EMPTY_VAL && a.value !== EMPTY_VAL) return -1
  return a.value.localeCompare(b.value, 'tr', { numeric: true })
}

export interface FilterableTableProps extends TableProps {
  filterable?: boolean
}

const TableRoot = forwardRef<HTMLTableElement, FilterableTableProps>(function TableRoot(
  { filterable = true, children, ...rest },
  forwardedRef,
) {
  const internalRef = useRef<HTMLTableElement>(null)
  const mergedRef = useMergedRef(internalRef, forwardedRef)

  const [filters, setFilters] = useState<Record<number, string[]>>({})
  const [dateFilters, setDateFilters] = useState<Record<number, DateFilter>>({})
  const [openCol, setOpenCol] = useState<number | null>(null)
  const [meta, setMeta] = useState<Record<number, ColumnMeta>>({})
  const [headers, setHeaders] = useState<Record<number, string>>({})
  const [emptyMatch, setEmptyMatch] = useState(false)

  const snapRef = useRef('')

  const toggleValue = useCallback((col: number, value: string) => {
    setFilters((prev) => {
      const cur = prev[col] ?? []
      const nextCol = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]
      const next = { ...prev }
      if (nextCol.length === 0) delete next[col]
      else next[col] = nextCol
      return next
    })
  }, [])

  const setDateFilter = useCallback((col: number, nextVal: DateFilter | null) => {
    setDateFilters((prev) => {
      const next = { ...prev }
      if (!nextVal || (!nextVal.from && !nextVal.to)) {
        delete next[col]
      } else {
        next[col] = nextVal
      }
      return next
    })
  }, [])

  const clearCol = useCallback((col: number) => {
    setFilters((prev) => {
      if (!(col in prev)) return prev
      const next = { ...prev }
      delete next[col]
      return next
    })
    setDateFilters((prev) => {
      if (!(col in prev)) return prev
      const next = { ...prev }
      delete next[col]
      return next
    })
  }, [])

  const clearAll = useCallback(() => {
    setFilters({})
    setDateFilters({})
    setOpenCol(null)
  }, [])

  const syncTable = useCallback(() => {
    const table = internalRef.current
    if (!table) return

    const tbody = table.tBodies[0]
    const headerRow = table.tHead?.rows[0]
    if (!tbody || !headerRow) return

    const dataRows = Array.from(tbody.rows).filter(isDataRow)
    const activeCount =
      Object.values(filters).reduce((sum, arr) => sum + arr.length, 0) +
      Object.values(dateFilters).filter((df) => df.from || df.to).length

    let visibleCount = 0
    for (const tr of dataRows) {
      const visible = !filterable || rowMatches(tr, filters, dateFilters)
      tr.hidden = !visible
      if (visible) visibleCount++
    }

    const nextHeaders: Record<number, string> = {}
    const colCount = headerRow.cells.length
    const nextMeta: Record<number, ColumnMeta> = {}

    for (let col = 0; col < colCount; col++) {
      const th = headerRow.cells[col]
      const thLabelEl = th?.querySelector('.th-filter-label') as HTMLElement | null
      nextHeaders[col] = (thLabelEl ? extractCellLabel(thLabelEl) : extractCellLabel(th)) || `Sütun ${col + 1}`

      let hasNonEmpty = false
      let hasInputs = false
      let sawDateCandidate = false
      let allDatesValid = true
      const counts = new Map<string, number>()
      const monthCounts = new Map<string, number>()

      for (const tr of dataRows) {
        const cell = tr.cells[col]
        if (!cell) continue
        if (cell.querySelector('input, select, textarea')) {
          hasInputs = true
        }
        const label = extractCellLabel(cell)
        if (label !== '') hasNonEmpty = true
        const isMeaningful = label !== '' && label !== '—'
        const dateKey = isMeaningful ? parseDateKey(label) : null
        if (isMeaningful) {
          sawDateCandidate = true
          if (!dateKey) allDatesValid = false
        }
        if (rowMatches(tr, filters, dateFilters, col)) {
          const val = label || EMPTY_VAL
          counts.set(val, (counts.get(val) ?? 0) + 1)
          if (dateKey) {
            const ym = dateKey.slice(0, 7)
            monthCounts.set(ym, (monthCounts.get(ym) ?? 0) + 1)
          }
        }
      }

      const isDate = !hasInputs && sawDateCandidate && allDatesValid

      for (const sel of filters[col] ?? []) {
        if (!counts.has(sel)) counts.set(sel, 0)
      }

      const options: ColumnOption[] = hasNonEmpty && !hasInputs && !isDate
        ? Array.from(counts.entries())
            .filter(([v]) => v !== EMPTY_VAL || counts.size > 1)
            .map(([value, count]) => ({ value, count }))
            .sort(sortOptions)
        : []

      const months: MonthOption[] = isDate
        ? Array.from(monthCounts.entries())
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([ym, count]) => ({ ym, label: formatMonthTr(ym), count }))
        : []

      nextMeta[col] = { options, hasValues: hasNonEmpty, hasInputs, isDate, months }
    }

    const nextEmpty = filterable && activeCount > 0 && dataRows.length > 0 && visibleCount === 0
    const snap = JSON.stringify({ nextMeta, nextHeaders, nextEmpty })
    if (snap !== snapRef.current) {
      snapRef.current = snap
      setMeta(nextMeta)
      setHeaders(nextHeaders)
      setEmptyMatch(nextEmpty)
    }
  }, [filterable, filters, dateFilters])

  useLayoutEffect(() => {
    syncTable()
    const tbody = internalRef.current?.tBodies[0]
    if (!tbody) return
    const obs = new MutationObserver(() => syncTable())
    obs.observe(tbody, { childList: true, subtree: true, characterData: true })
    return () => obs.disconnect()
  }, [syncTable])

  const ctxValue = useMemo<TableFilterContextValue>(
    () => ({
      enabled: filterable,
      filters,
      dateFilters,
      openCol,
      setOpenCol,
      toggleValue,
      setDateFilter,
      clearCol,
      clearAll,
      meta,
    }),
    [filterable, filters, dateFilters, openCol, toggleValue, setDateFilter, clearCol, clearAll, meta],
  )

  const activeEntries = useMemo(() => {
    const cat = Object.entries(filters).flatMap(([k, vals]) =>
      vals.map((v) => ({
        key: `cat:${k}:${v}`,
        col: Number(k),
        label: v,
        onRemove: () => toggleValue(Number(k), v),
      })),
    )
    const dates = Object.entries(dateFilters)
      .filter(([, df]) => df.from || df.to)
      .map(([k, df]) => ({
        key: `date:${k}`,
        col: Number(k),
        label: formatDateRangeLabel(df),
        onRemove: () => setDateFilter(Number(k), null),
      }))
    return [...cat, ...dates]
  }, [filters, dateFilters, toggleValue, setDateFilter])

  return (
    <TableFilterContext.Provider value={ctxValue}>
      {filterable && activeEntries.length > 0 && (
        <div className="table-filter-bar no-print" role="region" aria-label={t('Aktif tablo filtreleri')}>
          {activeEntries.map((entry) => (
            <button
              key={entry.key}
              type="button"
              className="table-filter-chip"
              onClick={entry.onRemove}
              aria-label={`${headers[entry.col] ?? t('Sütun')}: ${entry.label}`}
            >
              <span>{headers[entry.col] ?? t('Sütun')}: <b>{entry.label === EMPTY_VAL ? t(EMPTY_VAL) : entry.label}</b></span>
              <IconX size={12} aria-hidden="true" />
            </button>
          ))}
          <Button size="compact-xs" variant="subtle" onClick={clearAll}>
            {t('Filtreleri temizle')}
          </Button>
        </div>
      )}
      <MantineTable ref={mergedRef} {...rest}>
        {children}
      </MantineTable>
      {emptyMatch && (
        <div className="table-filter-empty no-print">
          <Text size="sm" c="dimmed">{t('Seçilen filtrelere uyan kayıt yok.')}</Text>
          <Button size="compact-xs" variant="subtle" onClick={clearAll}>
            {t('Filtreleri temizle')}
          </Button>
        </div>
      )}
    </TableFilterContext.Provider>
  )
})

function DateFilterPanel({
  colIdx,
  dateFilter,
  months,
  onChange,
}: {
  colIdx: number
  dateFilter: DateFilter | undefined
  months: MonthOption[]
  onChange: (col: number, next: DateFilter | null) => void
}) {
  const from = dateFilter?.from ?? ''
  const to = dateFilter?.to ?? ''
  const today = localIsoDate(0)
  const thisMonthYm = today.slice(0, 7)

  const presets: { label: string; range: DateFilter }[] = [
    { label: t('Bugün'), range: { from: today, to: today } },
    { label: t('Son 7 gün'), range: { from: localIsoDate(-6), to: today } },
    { label: t('Son 30 gün'), range: { from: localIsoDate(-29), to: today } },
    { label: t('Bu ay'), range: monthBounds(thisMonthYm) },
  ]

  const isSameRange = (r: DateFilter) => from === r.from && to === r.to

  return (
    <div className="th-date-panel">
      <div className="th-date-presets">
        {presets.map((p) => {
          const active = isSameRange(p.range)
          return (
            <button
              key={p.label}
              type="button"
              className="th-date-chip"
              data-active={active || undefined}
              onClick={() => onChange(colIdx, active ? null : p.range)}
            >
              {p.label}
            </button>
          )
        })}
      </div>

      <div className="th-date-inputs">
        <TextInput
          type="date"
          size="xs"
          label={t('Başlangıç')}
          value={from}
          onChange={(e) => {
            const v = e.currentTarget.value
            const nextTo = to && v && v > to ? v : to
            onChange(colIdx, v || nextTo ? { from: v, to: nextTo } : null)
          }}
        />
        <TextInput
          type="date"
          size="xs"
          label={t('Bitiş')}
          value={to}
          onChange={(e) => {
            const v = e.currentTarget.value
            const nextFrom = from && v && v < from ? v : from
            onChange(colIdx, nextFrom || v ? { from: nextFrom, to: v } : null)
          }}
        />
      </div>

      {months.length > 0 && (
        <div>
          <Text size="xs" c="dimmed" mb={4}>{t('Aylar')}</Text>
          <div className="th-date-months">
            {months.map((m) => {
              const range = monthBounds(m.ym)
              const active = isSameRange(range)
              return (
                <button
                  key={m.ym}
                  type="button"
                  className="th-date-chip"
                  data-active={active || undefined}
                  onClick={() => onChange(colIdx, active ? null : range)}
                >
                  <span>{m.label}</span>
                  <span className="th-date-chip-count">{m.count}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

const FilterableTh = forwardRef<HTMLTableCellElement, TableThProps>(function FilterableTh(
  { children, colSpan, ta, ...rest },
  forwardedRef,
) {
  useI18n()
  const label = tNode(children)
  const ctx = useContext(TableFilterContext)
  const internalRef = useRef<HTMLTableCellElement>(null)
  const mergedRef = useMergedRef(internalRef, forwardedRef)
  const [colIdx, setColIdx] = useState<number | null>(null)
  const [inThead, setInThead] = useState(false)
  const [search, setSearch] = useState('')

  useLayoutEffect(() => {
    const el = internalRef.current
    if (!el) return
    setColIdx(el.cellIndex)
    setInThead(Boolean(el.closest('thead')))
  }, [children])

  const colMeta = colIdx !== null ? ctx?.meta[colIdx] : undefined
  const selected = colIdx !== null ? (ctx?.filters[colIdx] ?? []) : []
  const dateFilter = colIdx !== null ? ctx?.dateFilters[colIdx] : undefined
  const hasDateFilter = Boolean(dateFilter?.from || dateFilter?.to)
  const activeBadgeCount = colMeta?.isDate ? (hasDateFilter ? 1 : 0) : selected.length

  const hasChildren = children !== null && children !== undefined && children !== '' && children !== false
  const canFilter = Boolean(
    ctx?.enabled &&
    inThead &&
    colIdx !== null &&
    hasChildren &&
    !(colSpan && colSpan > 1) &&
    !colMeta?.hasInputs &&
    (colMeta?.hasValues || activeBadgeCount > 0),
  )

  const isOpen = canFilter && ctx?.openCol === colIdx
  const options = colMeta?.options ?? []
  const q = search.trim().toLocaleLowerCase(getLocale())
  const visibleOptions = q
    ? options.filter((o) => o.value.toLocaleLowerCase(getLocale()).includes(q))
    : options
  const totalFilterCols = ctx
    ? new Set([
        ...Object.keys(ctx.filters),
        ...Object.entries(ctx.dateFilters).filter(([, df]) => df.from || df.to).map(([k]) => k),
      ]).size
    : 0

  return (
    <MantineTable.Th ref={mergedRef} colSpan={colSpan} ta={ta} {...rest}>
      {canFilter && ctx && colIdx !== null ? (
        <Popover
          opened={isOpen}
          onChange={(open) => {
            ctx.setOpenCol(open ? colIdx : null)
            if (!open) setSearch('')
          }}
          position={ta === 'right' ? 'bottom-end' : 'bottom-start'}
          shadow="md"
          withinPortal
        >
          <Popover.Target>
            <button
              type="button"
              className="th-filter-btn"
              data-align={ta === 'right' ? 'right' : undefined}
              data-active={activeBadgeCount > 0 || undefined}
              data-open={isOpen || undefined}
              aria-expanded={isOpen}
              aria-haspopup="dialog"
              onClick={() => {
                ctx.setOpenCol(isOpen ? null : colIdx)
                if (isOpen) setSearch('')
              }}
            >
              <span className="th-filter-label">{label}</span>
              {activeBadgeCount > 0 && <span className="th-filter-badge">{activeBadgeCount}</span>}
              <IconChevronDown size={13} className="th-filter-arrow" aria-hidden="true" />
            </button>
          </Popover.Target>
          <Popover.Dropdown className="th-filter-dropdown" data-date={colMeta?.isDate || undefined} p="xs">
            <Group justify="space-between" mb={6} gap="xs">
              <Text size="xs" fw={700} truncate>{label}</Text>
              {activeBadgeCount > 0 && (
                <Button size="compact-xs" variant="subtle" onClick={() => ctx.clearCol(colIdx)}>
                  {t('Temizle')}
                </Button>
              )}
            </Group>
            {colMeta?.isDate ? (
              <DateFilterPanel
                colIdx={colIdx}
                dateFilter={dateFilter}
                months={colMeta.months}
                onChange={ctx.setDateFilter}
              />
            ) : (
              <>
                {options.length > 6 && (
                  <TextInput
                    size="xs"
                    mb={6}
                    placeholder={t('Seçenek ara...')}
                    value={search}
                    onChange={(e) => setSearch(e.currentTarget.value)}
                  />
                )}
                <div className="th-filter-list">
                  {visibleOptions.map((opt) => {
                    const checked = selected.includes(opt.value)
                    const optLabel = opt.value === EMPTY_VAL ? t(EMPTY_VAL) : opt.value
                    return (
                      <label key={opt.value} className="th-filter-opt">
                        <Checkbox
                          size="xs"
                          checked={checked}
                          onChange={() => ctx.toggleValue(colIdx, opt.value)}
                        />
                        <span className="th-filter-opt-text" title={optLabel}>{optLabel}</span>
                        <span className="th-filter-opt-count">{opt.count}</span>
                      </label>
                    )
                  })}
                  {visibleOptions.length === 0 && (
                    <Text size="xs" c="dimmed" py={6} ta="center">{t('Seçenek yok')}</Text>
                  )}
                </div>
              </>
            )}
            {totalFilterCols > 1 && (
              <Group justify="flex-end" mt={6} pt={6} style={{ borderTop: '1px solid var(--app-border)' }}>
                <Button size="compact-xs" variant="subtle" onClick={ctx.clearAll}>
                  {t('Tüm filtreleri temizle')}
                </Button>
              </Group>
            )}
          </Popover.Dropdown>
        </Popover>
      ) : (
        label
      )}
    </MantineTable.Th>
  )
})

export const Table = Object.assign(TableRoot, {
  Thead: MantineTable.Thead,
  Tbody: MantineTable.Tbody,
  Tfoot: MantineTable.Tfoot,
  Tr: MantineTable.Tr,
  Th: FilterableTh,
  Td: MantineTable.Td,
  Caption: MantineTable.Caption,
  ScrollContainer: MantineTable.ScrollContainer,
})
