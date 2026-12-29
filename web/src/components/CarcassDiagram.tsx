import { useComputedColorScheme } from '@mantine/core'
import type { CSSProperties } from 'react'
import beef from '../assets/carcass/beef.json'
import lamb from '../assets/carcass/lamb.json'
import { SPECIES_LABEL } from '../lib/animalIntake'
import type { AnimalSpecies, CarcassRegionKey, ForecastPart } from '../lib/api'
import { num } from '../lib/format'
import { useI18n } from '../lib/i18n'

const SCHEMA = { lamb, beef }

// Ağır parça koyu, hafif parça bir ton açık; hepsinin üstünde yazı kontrastı en az 4.5:1.
// Koyu temada kart zaten siyah olduğundan ton kemik beyazından başlar.
const LIGHT_SHADES = [5, 6, 7]
const DARK_SHADES = [3, 2, 1]

// Dar bölgelere sığsın: birim panel başlığındadır, 100 kg ve üstünde ondalık yazılmaz.
function rangeLabel(p: ForecastPart): string {
  const digits = Number(p.kg_high) >= 100 ? 0 : 1
  return `${num(p.kg_low, digits, digits)}–${num(p.kg_high, digits, digits)}`
}

/** Kasap şeması: bölge üstünde parça adı ve beklenen kg aralığı. Aynı değerler tabloda da vardır. */
export function CarcassDiagram({
  species,
  parts,
  active = null,
  onActive,
}: {
  species: AnimalSpecies
  parts: ForecastPart[]
  active?: string | null
  onActive?: (part: CarcassRegionKey | null) => void
}) {
  const { t } = useI18n()
  const schema = SCHEMA[species]
  const dark = useComputedColorScheme('light') === 'dark'
  const shades = dark ? DARK_SHADES : LIGHT_SHADES
  const byKey = new Map<string, ForecastPart>(parts.map((p) => [p.part, p]))
  const mids = schema.regions.map((r) => Number(byKey.get(r.id)?.kg_mid ?? 0))
  const min = Math.min(...mids)
  const span = Math.max(...mids) - min
  const highlighted = schema.regions.some((r) => r.id === active)

  return (
    <svg
      className="carcass"
      data-species={species}
      viewBox={schema.viewBox.join(' ')}
      role="img"
      aria-label={`${t(SPECIES_LABEL[species])} ${t('parça şeması')}. ${schema.regions
        .map((r) => {
          const p = byKey.get(r.id)
          return `${t(r.label)}: ${p ? `${rangeLabel(p)} kg` : '—'}`
        })
        .join(', ')}`}
    >
      <g className="carcass-decor">
        {schema.decor.map((decor) => <path key={decor.d} d={decor.d} />)}
      </g>
      {schema.regions.map((r, i) => {
        const part = byKey.get(r.id)
        const shade = shades[span > 0 ? Math.min(2, Math.floor(((mids[i] - min) / span) * 3)) : 2]
        const [x, y] = r.labelAt
        return (
          <g
            key={r.id}
            className="carcass-region"
            style={{ '--carcass-tone': `var(--mantine-color-brand-${shade})` } as CSSProperties}
            data-faded={(highlighted && r.id !== active) || undefined}
            onMouseEnter={() => onActive?.(r.id as CarcassRegionKey)}
            onMouseLeave={() => onActive?.(null)}
          >
            <path d={r.d} />
            <text className="carcass-name" x={x} y={y - 3}>{t(r.label)}</text>
            <text className="carcass-kg" x={x} y={y + 14}>{part ? rangeLabel(part) : '—'}</text>
          </g>
        )
      })}
    </svg>
  )
}
