// Sayfaların ortak tasarım dili: başlık (üst satır + büyük başlık + düğmeler), nokta-matris zeminli ve
// alt mini grafikli özet kartları, filtre çipleri. Görünüm app.css'te (.stat-card, .sc-*, .filter-chip).
import { Group, Text, Title, UnstyledButton, type MantineSpacing } from '@mantine/core'
import { IconChartBar, IconChartLine, type TablerIcon } from '@tabler/icons-react'
import { useId, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { money, num } from '../lib/format'

// Özet kartları filtreden bağımsız, bu limitle çekilen listeden hesaplanır (backend MaxLimit).
export const SUMMARY_LIMIT = 1000

// mb: Stack içindeki sayfalarda Stack'in kendi aralığı eklendiği için küçültülür ("xs").
export function PageHeader({ eyebrow, title, badges, actions, mb = 'lg' }: {
  eyebrow?: ReactNode; title: ReactNode; badges?: ReactNode; actions?: ReactNode; mb?: MantineSpacing
}) {
  return (
    <Group justify="space-between" align="flex-end" mb={mb} gap="md">
      <div>
        {eyebrow && <Text size="sm" c="dimmed" mb={2}>{eyebrow}</Text>}
        <Group gap="sm">
          <Title order={1} fz={30} lh={1.15}>{title}</Title>
          {badges}
        </Group>
      </div>
      {actions && <Group gap="xs" className="page-actions">{actions}</Group>}
    </Group>
  )
}

// Toplam/durum kartının dağılım şeridindeki bir dilim.
export interface StatSegment { label: string; value: number; color: string }

export interface StatPoint { label: string; value: number }

function utcDayFromDate(d: Date, offsetDays = 0): string {
  const copy = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + offsetDays))
  return copy.toISOString().slice(0, 10)
}

// Kayıtlardan son `days` günün günlük serisini üretir (etiket: GG/AA).
// Tüm kayıtlar pencerenin gerisinde kalmışsa pencere en son kayıt gününe hizalanır.
export function dailySeries<T>(
  items: T[] | undefined,
  getDate: (item: T) => string | null | undefined,
  days = 30,
  getWeight?: (item: T) => number,
): StatPoint[] | undefined {
  if (!items) return undefined
  const today = new Date()
  const todayKey = utcDayFromDate(today, 0)
  const defaultStart = utcDayFromDate(today, 1 - days)

  const parsed: { day: string; w: number }[] = []
  let latestDay = ''
  for (const it of items) {
    const raw = getDate(it)
    if (!raw) continue
    const day = raw.slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    const w = getWeight ? getWeight(it) : 1
    parsed.push({ day, w: Number.isFinite(w) ? w : 0 })
    if (day > latestDay) latestDay = day
  }

  let anchor = today
  if (parsed.length > 0 && latestDay && latestDay < defaultStart) {
    anchor = new Date(`${latestDay}T00:00:00Z`)
  } else if (latestDay > todayKey) {
    anchor = new Date(`${latestDay}T00:00:00Z`)
  }

  const dayKeys = Array.from({ length: days }, (_, i) => utcDayFromDate(anchor, i + 1 - days))
  const byDay = new Map(dayKeys.map((k) => [k, 0]))
  for (const p of parsed) {
    if (byDay.has(p.day)) byDay.set(p.day, byDay.get(p.day)! + p.w)
  }

  return dayKeys.map((k) => ({
    label: `${k.slice(8, 10)}/${k.slice(5, 7)}`,
    value: byDay.get(k)!,
  }))
}

const SEG_COLOR: Record<string, string> = {
  brand: 'var(--mantine-color-brand-filled)',
  green: 'var(--mantine-color-green-filled)',
  gold: 'var(--mantine-color-gold-6)',
  red: 'var(--mantine-color-red-filled)',
  gray: 'var(--mantine-color-gray-4)',
}
const segColor = (color: string) => SEG_COLOR[color] ?? `var(--mantine-color-${color}-filled)`

const VIZ_W = 240
const VIZ_H = 54

function smoothLine(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  let d = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`
  for (let i = 1; i < points.length; i++) {
    const mx = (points[i - 1].x + points[i].x) / 2
    d += ` C${mx.toFixed(2)},${points[i - 1].y.toFixed(2)} ${mx.toFixed(2)},${points[i].y.toFixed(2)} ${points[i].x.toFixed(2)},${points[i].y.toFixed(2)}`
  }
  return d
}

// Özet kartı: nokta-matris zemin + köşe tonu, üstte başlık/grafik anahtarı/oran, ortada ana sayı,
// altta tam genişlikte etkileşimli alan çizgisi, çubuk veya dağılım şeridi.
export function StatCard({
  label,
  value,
  tone = 'brand',
  part,
  of,
  segments,
  sub,
  hint,
  valueColor,
  series,
  period,
  formatPoint,
  to,
  onClick,
  active,
}: {
  label: string
  value: ReactNode
  icon?: TablerIcon
  tone?: string
  part?: number
  of?: number
  segments?: StatSegment[]
  sub?: ReactNode
  hint?: ReactNode
  hintColor?: string
  valueColor?: string
  series?: StatPoint[]
  period?: string
  formatPoint?: (v: number) => string
  to?: string
  onClick?: () => void
  active?: boolean
}) {
  const uid = useId().replace(/:/g, '')
  const [chartMode, setChartMode] = useState<'line' | 'bar'>('line')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [hoverShare, setHoverShare] = useState(false)

  const share = part != null && of ? part / of : part != null && of === 0 ? 0 : null
  const shownSegments = segments?.filter((x) => x.value > 0) ?? []
  const segTotal = shownSegments.reduce((s, x) => s + x.value, 0)
  const hasSeries = Boolean(series && series.length > 0)
  const fmtVal = formatPoint ?? ((v: number) => num(v))

  const handleMouseMove = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))

    if (hasSeries && series) {
      if (chartMode === 'bar') {
        const i = Math.min(series.length - 1, Math.floor(ratio * series.length))
        setHoverIdx(i)
      } else {
        const i = Math.round(ratio * (series.length - 1))
        setHoverIdx(Math.min(series.length - 1, Math.max(0, i)))
      }
      return
    }

    if (shownSegments.length > 0 && segTotal > 0) {
      let acc = 0
      for (let i = 0; i < shownSegments.length; i++) {
        acc += shownSegments[i].value / segTotal
        if (ratio <= acc || i === shownSegments.length - 1) {
          setHoverIdx(i)
          return
        }
      }
      return
    }

    if (share != null) {
      setHoverShare(true)
    }
  }

  const handleMouseLeave = () => {
    setHoverIdx(null)
    setHoverShare(false)
  }

  const periodLabel = period ?? (hasSeries ? 'Son 30 gün' : undefined)

  // Alt grafik hesaplamaları
  let seriesCoords: { x: number; y: number; xPct: number; yPct: number }[] = []
  let activePointIdx = -1
  let linePath = ''
  let areaPath = ''
  if (hasSeries && series) {
    const max = Math.max(...series.map((p) => p.value), 0)
    const n = series.length
    seriesCoords = series.map((p, i) => {
      const t = n > 1 ? i / (n - 1) : 0.5
      const x = t * (VIZ_W - 6) + 3
      const xPct = t * 97.5 + 1.25
      const y = max === 0 ? 28 : VIZ_H - 6 - (p.value / max) * (VIZ_H - 16)
      const yPct = (y / VIZ_H) * 100
      return { x, y, xPct, yPct }
    })
    activePointIdx = hoverIdx != null && hoverIdx < series.length ? hoverIdx : series.length - 1
    linePath = smoothLine(seriesCoords)
    if (seriesCoords.length > 0) {
      const first = seriesCoords[0]
      const last = seriesCoords[seriesCoords.length - 1]
      areaPath = `${linePath} L${last.x.toFixed(2)},${VIZ_H} L${first.x.toFixed(2)},${VIZ_H} Z`
    }
  }

  // Tooltip konum/metin hesabı
  let tooltip: { leftPct: number; topLabel: string; mainLabel: string } | null = null
  if (hasSeries && series && hoverIdx != null && series[hoverIdx]) {
    const p = series[hoverIdx]
    const rawPct = seriesCoords[hoverIdx]?.xPct ?? 50
    tooltip = {
      leftPct: Math.min(82, Math.max(18, rawPct)),
      topLabel: p.label,
      mainLabel: fmtVal(p.value),
    }
  } else if (shownSegments.length > 0 && hoverIdx != null && shownSegments[hoverIdx]) {
    const seg = shownSegments[hoverIdx]
    let start = 0
    for (let i = 0; i < hoverIdx; i++) start += shownSegments[i].value / segTotal
    const mid = (start + seg.value / segTotal / 2) * 100
    tooltip = {
      leftPct: Math.min(82, Math.max(18, mid)),
      topLabel: seg.label,
      mainLabel: `${num(seg.value)} (%${Math.round((seg.value / segTotal) * 100)})`,
    }
  } else if (share != null && hoverShare) {
    tooltip = {
      leftPct: Math.min(82, Math.max(18, share * 100)),
      topLabel: label,
      mainLabel: `${num(part)} / ${num(of)} (%${Math.round(share * 100)})`,
    }
  }

  return (
    <article
      className="stat-card"
      data-tone={tone}
      data-active={active || undefined}
      data-interactive={to || onClick ? 'true' : undefined}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <header className="sc-head">
        <div className="sc-head-left">
          {to ? (
            <Link to={to} className="sc-trigger">
              <span className="sc-title">{label}</span>
            </Link>
          ) : onClick ? (
            <button type="button" className="sc-trigger" aria-pressed={active} onClick={onClick}>
              <span className="sc-title">{label}</span>
            </button>
          ) : (
            <span className="sc-title">{label}</span>
          )}
          {hasSeries && (
            <div className="sc-toggle" role="group" aria-label={`${label} grafik türü`}>
              <button
                type="button"
                className="sc-toggle-btn"
                data-active={chartMode === 'line' || undefined}
                aria-pressed={chartMode === 'line'}
                title="Çizgi grafik"
                onClick={(e) => { e.stopPropagation(); setChartMode('line') }}
              >
                <IconChartLine size={13} stroke={1.9} />
              </button>
              <button
                type="button"
                className="sc-toggle-btn"
                data-active={chartMode === 'bar' || undefined}
                aria-pressed={chartMode === 'bar'}
                title="Çubuk grafik"
                onClick={(e) => { e.stopPropagation(); setChartMode('bar') }}
              >
                <IconChartBar size={13} stroke={1.9} />
              </button>
            </div>
          )}
        </div>

        <div className="sc-meta">
          {share != null && (
            <span className="sc-pct">%{Math.round(share * 100)}</span>
          )}
          {hint != null && <span className="sc-hint">{hint}</span>}
          {periodLabel && <span className="sc-period">{periodLabel}</span>}
        </div>
      </header>

      <div className="sc-hero">
        <div
          className="sc-value"
          data-color={valueColor || undefined}
        >
          {value}
        </div>
        {sub != null && (
          <div className="sc-sub" title={typeof sub === 'string' ? sub : undefined}>
            {sub}
          </div>
        )}
      </div>

      <div className="sc-viz">
        {tooltip && (
          <div className="sc-tooltip" style={{ left: `${tooltip.leftPct}%` }}>
            <span className="sc-tooltip-k">{tooltip.topLabel}</span>
            <span className="sc-tooltip-v">{tooltip.mainLabel}</span>
          </div>
        )}

        {hasSeries && series ? (
          chartMode === 'line' ? (
            <>
              <svg
                className="sc-svg"
                viewBox={`0 0 ${VIZ_W} ${VIZ_H}`}
                preserveAspectRatio="none"
                aria-hidden
              >
                <defs>
                  <linearGradient id={`sc-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--sc-accent)" stopOpacity={0.34} />
                    <stop offset="100%" stopColor="var(--sc-accent)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <path d={areaPath} fill={`url(#sc-grad-${uid})`} />
                <path
                  d={linePath}
                  fill="none"
                  stroke="var(--sc-accent)"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {activePointIdx >= 0 && seriesCoords[activePointIdx] && (
                <span
                  className="sc-dot"
                  style={{
                    left: `${seriesCoords[activePointIdx].xPct}%`,
                    top: `${seriesCoords[activePointIdx].yPct}%`,
                  }}
                  aria-hidden
                />
              )}
            </>
          ) : (
            <div className="sc-bars" aria-hidden>
              {(() => {
                const max = Math.max(...series.map((p) => p.value), 0)
                return series.map((p, i) => {
                  const hPct = max > 0 ? Math.max(p.value > 0 ? 12 : 4, (p.value / max) * 86) : 5
                  const isZero = p.value === 0
                  return (
                    <span
                      key={`${p.label}-${i}`}
                      className="sc-bar"
                      data-zero={isZero || undefined}
                      data-hot={hoverIdx === i || undefined}
                      style={{ height: `${hPct}%` }}
                    />
                  )
                })
              })()}
            </div>
          )
        ) : shownSegments.length > 0 ? (
          <div
            className="sc-segs"
            role="img"
            aria-label={shownSegments.map((x) => `${x.label} ${x.value}`).join(', ')}
          >
            {shownSegments.map((x, i) => (
              <span
                key={x.label}
                className="sc-seg"
                data-hot={hoverIdx === i || undefined}
                style={{
                  flex: `${x.value} 1 0`,
                  '--seg-c': segColor(x.color),
                } as React.CSSProperties}
              />
            ))}
          </div>
        ) : share != null ? (
          <div className="sc-share-viz" aria-hidden>
            <div
              className="sc-share-fill"
              style={{ width: `${Math.max(2, share * 100)}%` }}
            />
            <span
              className="sc-dot"
              style={{
                left: `${Math.min(98.5, Math.max(1.5, share * 100))}%`,
                top: '55%',
              }}
            />
          </div>
        ) : (
          <div className="sc-share-viz" aria-hidden>
            <div className="sc-share-fill" style={{ width: '100%', opacity: 0.45 }} />
          </div>
        )}
      </div>
    </article>
  )
}

// capped: özet listesi SUMMARY_LIMIT'e takıldı, rakamlar son kayıtlarla sınırlı.
export function StatGrid({ children, capped, cols = 4 }: { children: ReactNode; capped?: boolean; cols?: 3 | 4 }) {
  return (
    <section className="stat-grid-wrap">
      <div className="stat-grid" data-cols={cols}>{children}</div>
      {capped && <Text size="xs" c="dimmed" mt={6}>Özet son {SUMMARY_LIMIT} kayda göre.</Text>}
    </section>
  )
}

export interface ChipOption { value: string; label: string; count?: number; color?: string }

// Tek seçimli filtre çipleri; null = "Tümü".
export function FilterChips({ value, onChange, options, allCount, allLabel = 'Tümü' }: {
  value: string | null; onChange: (v: string | null) => void; options: ChipOption[]; allCount?: number; allLabel?: string
}) {
  const chip = (v: string | null, label: string, count?: number, color?: string) => (
    <UnstyledButton key={v ?? ''} className="filter-chip" data-active={value === v || undefined}
      aria-pressed={value === v} onClick={() => onChange(v)}>
      {color && <span className="chip-dot" style={{ background: `var(--mantine-color-${color}-filled)` }} />}
      {label}
      {count != null && <span className="chip-count">{count}</span>}
    </UnstyledButton>
  )
  return (
    <Group gap={6}>
      {chip(null, allLabel, allCount)}
      {options.map((o) => chip(o.value, o.label, o.count, o.color))}
    </Group>
  )
}

export const eur = (n: number) => money(n)

export function countBy<T>(items: T[] | undefined, key: (t: T) => string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const it of items ?? []) out[key(it)] = (out[key(it)] ?? 0) + 1
  return out
}

// Ağırlığı en büyük anahtar (ör. en çok alış yapılan tedarikçi); liste boşsa undefined.
export function topBy<T>(items: T[] | undefined, key: (t: T) => string, weight: (t: T) => number): string | undefined {
  const sums: Record<string, number> = {}
  for (const it of items ?? []) sums[key(it)] = (sums[key(it)] ?? 0) + weight(it)
  return Object.entries(sums).sort((x, y) => y[1] - x[1])[0]?.[0]
}
