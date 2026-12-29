import { Divider, Text } from '@mantine/core'
import { OFF_DIAGRAM_PARTS, PART_LABEL } from '../lib/animalIntake'
import type { AnimalIntake } from '../lib/api'
import { num } from '../lib/format'
import { CarcassDiagram } from './CarcassDiagram'
import { useIntakeForecast } from './IntakeForecast'
import { useI18n } from '../lib/i18n'

/**
 * Yazdırılan fişteki tahmini parça dağılımı; ekranda gizlidir. Fiş tedarikçiye verilebildiği için
 * satış fiyatı ve kâr basılmaz. Tahmin yoksa fiş şemasız yazdırılır.
 */
export function IntakePrintForecast({ intake }: { intake: AnimalIntake }) {
  const { t } = useI18n()
  const { data } = useIntakeForecast(intake)
  if (!data) return null
  const rest = data.parts.filter((p) => OFF_DIAGRAM_PARTS[intake.species].includes(p.part))

  return (
    <div className="intake-print-forecast">
      <Divider label={t('Tahmini Parça Dağılımı (kg)')} labelPosition="left" mb="xs" />
      <CarcassDiagram species={intake.species} parts={data.parts} />
      <Text size="sm" ta="center" mt="xs">
        {rest.map((p) => `${t(PART_LABEL[p.part])}: ${num(p.kg_low, 1, 1)}–${num(p.kg_high, 1, 1)} kg`).join('   ·   ')}
      </Text>
      <Text size="xs" c="dimmed" ta="center">{t('Model tahminidir, tartılmış ağırlık değildir.')}</Text>
    </div>
  )
}
