import {
  Alert, Card, Group, Paper, Stack, Text,
} from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { Table } from './Table'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import butIcon from '../assets/cuts/but.svg?raw'
import fireIcon from '../assets/cuts/fire.svg?raw'
import gerdanIcon from '../assets/cuts/gerdan.svg?raw'
import kaburgaIcon from '../assets/cuts/kaburga.svg?raw'
import kiymaIcon from '../assets/cuts/kiyma.svg?raw'
import kolIcon from '../assets/cuts/kol.svg?raw'
import sirtIcon from '../assets/cuts/sirt.svg?raw'
import {
  OFF_DIAGRAM_PARTS, PART_LABEL, estimateOffalParts, formatUnknownFieldsHint, isWastePart, scalePct, speciesText,
} from '../lib/animalIntake'
import {
  ApiError, apiGet,
  type AnimalIntake, type AnimalIntakeForecast, type ForecastPart, type IntakePartKey,
} from '../lib/api'
import { money, num, pct, unitCost } from '../lib/format'
import { CarcassDiagram } from './CarcassDiagram'
import { InlineSvg } from './InlineSvg'
import { StatusText } from './StatusText'
import HerdLoader from './HerdLoader'
import { useI18n } from '../lib/i18n'

const LAMB_ICON: Partial<Record<IntakePartKey, string>> = {
  but: butIcon, kol: kolIcon, sirt: sirtIcon, kaburga: kaburgaIcon, gerdan: gerdanIcon, kiyma: kiymaIcon, fire: fireIcon,
}
// Dana kesimlerinin çizimi yok (kuzu butu dana butuna benzemez); yalnız kıyma ve fire ortak.
const BEEF_ICON: Partial<Record<IntakePartKey, string>> = { kiymalik: kiymaIcon, kemik_fire: fireIcon }

/** Ekrandaki panel ile yazdırılan fiş aynı sorguyu paylaşır. */
export function useIntakeForecast(intake: AnimalIntake) {
  return useQuery({
    queryKey: ['animal-intake-forecast', intake.id, intake.updated_at],
    queryFn: () => apiGet<AnimalIntakeForecast>(`/animal-intakes/${intake.id}/forecast`),
    retry: false,
  })
}

export function IntakeForecast({ intake }: { intake: AnimalIntake }) {
  const { t } = useI18n()
  // Şema ile tablo aynı parçayı birlikte vurgular.
  const [active, setActive] = useState<string | null>(null)
  const icons = intake.species === 'beef' ? BEEF_ICON : LAMB_ICON

  const { data, isLoading, error } = useIntakeForecast(intake)

  if (isLoading) {
    return (
      <Card withBorder>
        <HerdLoader compact label={t('Parçalama tahmini hesaplanıyor')} />
      </Card>
    )
  }

  if (error) {
    if (error instanceof ApiError && error.status === 503) {
      return (
        <Alert color="gold" title={t('Parçalama Tahmini')}>
          {t('Tahmin servisi şu an kullanılamıyor; fiş işlemleri çalışmaya devam eder.')}
        </Alert>
      )
    }
    return (
      <Alert color="red" title={t('Parçalama Tahmini')}>
        {error instanceof ApiError ? error.message : t('Tahmin yüklenemedi')}
      </Alert>
    )
  }

  const f = data!
  const partByKey = new Map<string, ForecastPart>(f.parts.map((p) => [p.part, p]))
  const offalParts = estimateOffalParts(intake.species, f.carcass)
  const profitMid = Number(f.totals.profit.mid)
  const isLivePreSlaughter = f.inputs.weight_basis === 'live' && f.dressing_ratio != null
  const SYNTHETIC_PREFIX = 'Model sentetik veriyle'
  const advisoryWarnings = f.warnings.filter((w) => !w.startsWith(SYNTHETIC_PREFIX))
  const footnoteWarnings = f.warnings.filter((w) => w.startsWith(SYNTHETIC_PREFIX))

  return (
    <Card withBorder className="forecast-card">
      <Group justify="space-between" align="flex-start" mb="sm" gap="sm" wrap="wrap">
        <div>
          <Text fw={600} size="lg">{t('Parçalama Tahmini')}</Text>
          <Text size="xs" c="dimmed">
            {t('Kapsam %{coverage} · {name} v{version}', {
              coverage: scalePct(f.model.coverage),
              name: f.model.name,
              version: f.model.version,
            })}
          </Text>
        </div>
        <Group gap="xs" wrap="wrap">
          {f.model.synthetic && (
            <StatusText>{t('Sentetik veriyle eğitilmiş model')}</StatusText>
          )}
          <StatusText color="brand">
            {intake.species === 'beef'
              ? t('Bu tedarikçiden {count} kapalı dana kesimi', { count: f.supplier_history.cutting })
              : t('Bu tedarikçiden {count} kapalı koyun kesimi', { count: f.supplier_history.cutting })}
          </StatusText>
          {f.unknown_fields.length > 0 && (
            <StatusText color="gold">{t(formatUnknownFieldsHint(f.unknown_fields))}</StatusText>
          )}
        </Group>
      </Group>

      {isLivePreSlaughter && f.dressing_ratio && (
        <Alert color="brand" variant="light" mb="md">
          {t('Tahmini karkas {low}–{high} kg (randıman %{rLow}–%{rHigh})', {
            low: num(f.carcass.low, 1, 1),
            high: num(f.carcass.high, 1, 1),
            rLow: scalePct(f.dressing_ratio.low),
            rHigh: scalePct(f.dressing_ratio.high),
          })}
        </Alert>
      )}

      {advisoryWarnings.map((w, i) => (
        <Alert key={i} color="gold" variant="light" mb="md" icon={<IconAlertTriangle size={16} />}>
          {w}
        </Alert>
      ))}

      <Paper withBorder p="md" radius="md" className="forecast-layout">
        <div className="carcass-panel">
          <div>
            <Text fz={26} fw={800} lh={1.1}>{speciesText(intake.species, intake.carcass_kind)}</Text>
            <Text size="sm" c="dimmed">
              {intake.species === 'beef'
                ? (intake.carcass_kind === 'boneless'
                  ? t('Kemiksiz karkastan parça başına beklenen et (kg)')
                  : t('Kemikli karkas alışından parçalanacak net et ve kemik/fire beklentisi (kg)'))
                : t('Kemikli parçalama beklentisi — kemikli parçalar, kemiksiz kıyma ve fire (kg)')}
            </Text>
          </div>
          <CarcassDiagram species={intake.species} parts={f.parts} active={active} onActive={setActive} />
          <Group gap="xl" justify="center" mt="md">
            {OFF_DIAGRAM_PARTS[intake.species].map((k) => {
              const p = partByKey.get(k)
              if (!p) return null
              return (
                <Group key={k} gap="sm" wrap="nowrap">
                  {icons[k] && <InlineSvg svg={icons[k]} size={30} />}
                  <div>
                    <Text fw={700} lh={1.2}>{t(PART_LABEL[k])}</Text>
                    <Text size="sm" c="dimmed">{num(p.kg_low, 1, 1)}–{num(p.kg_high, 1, 1)} kg</Text>
                  </div>
                </Group>
              )
            })}
          </Group>
        </div>

        <div className="forecast-totals">
          <div>
            <Text size="sm" c="dimmed">{t('Toplam maliyet')}</Text>
            <Text fz={26} fw={700}>{money(f.totals.total_cost)}</Text>
          </div>
          <div>
            <Text size="sm" c="dimmed">{t('Karkas kg maliyeti')}</Text>
            {isLivePreSlaughter ? (
              <>
                <Text fz={20} fw={700}>
                  {unitCost(f.totals.effective_cost_per_kg.low)} – {unitCost(f.totals.effective_cost_per_kg.high)}
                </Text>
                <Text size="sm" c="dimmed">{t('Orta: {cost}/kg', { cost: unitCost(f.totals.effective_cost_per_kg.mid) })}</Text>
              </>
            ) : (
              <>
                <Text fz={26} fw={700}>{unitCost(f.totals.effective_cost_per_kg.mid)}</Text>
                {f.inputs.carcass_state === 'hot' && f.inputs.carcass_weight_kg && f.inputs.carcass_weight_cold_kg && (
                  <Text size="sm" c="dimmed">
                    {t('{hot} kg sıcak → {cold} kg soğuk (-%2 soğuma firesi)', {
                      hot: num(f.inputs.carcass_weight_kg),
                      cold: num(f.inputs.carcass_weight_cold_kg, 1, 3),
                    })}
                  </Text>
                )}
              </>
            )}
          </div>
          <div>
            <Text size="sm" c="dimmed">{t('Beklenen ciro')}</Text>
            <Text fz={26} fw={700}>{money(f.totals.revenue.mid)}</Text>
            <Text size="sm" c="dimmed">
              {t('En kötü {low} – en iyi {high}', {
                low: money(f.totals.revenue.low),
                high: money(f.totals.revenue.high),
              })}
            </Text>
          </div>
          <div>
            <Text size="sm" c="dimmed">{t('Beklenen brüt kâr')}</Text>
            <Text fz={26} fw={700} c={profitMid >= 0 ? undefined : 'red'}>{money(f.totals.profit.mid)}</Text>
            <Text size="sm" c="dimmed">
              {t('En kötü {low} – en iyi {high}', {
                low: money(f.totals.profit.low),
                high: money(f.totals.profit.high),
              })}
            </Text>
          </div>
          <div>
            <Text size="sm" c="dimmed">{t('Marj')}</Text>
            <Text fz={26} fw={700}>{pct(f.totals.margin_pct_mid)}</Text>
          </div>
        </div>
      </Paper>

      <Stack gap="md">
        <div tabIndex={0} role="region" aria-label={t('Parçalama tablosu')}>
          <Table.ScrollContainer minWidth={560}>
            <Table striped highlightOnHover withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('Parça')}</Table.Th>
                  <Table.Th ta="right">{t('Aralık (kg)')}</Table.Th>
                  <Table.Th ta="right">{t('Orta (kg)')}</Table.Th>
                  <Table.Th ta="right">{t('Satış €/kg')}</Table.Th>
                  <Table.Th ta="right">{t('Maliyet €/kg')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {f.parts.map((p) => (
                  <Table.Tr
                    key={p.part}
                    className="forecast-row"
                    data-active={active === p.part || undefined}
                    onMouseEnter={() => setActive(p.part)}
                    onMouseLeave={() => setActive(null)}
                  >
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>
                      {intake.species === 'lamb' && <InlineSvg svg={icons[p.part]!} size={20} className="forecast-icon" />}
                      {isWastePart(p.part) ? (
                        <Text span c="red" fw={500}>{PART_LABEL[p.part] ? t(PART_LABEL[p.part]) : p.item_name}</Text>
                      ) : (
                        PART_LABEL[p.part] ? t(PART_LABEL[p.part]) : p.item_name
                      )}
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {num(p.kg_low, 3, 3)} – {num(p.kg_high, 3, 3)} kg
                    </Table.Td>
                    <Table.Td ta="right" fw={600} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {num(p.kg_mid, 3, 3)} kg
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {isWastePart(p.part) ? '—' : unitCost(p.sale_price)}
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {isWastePart(p.part) ? '—' : unitCost(p.cost_per_kg)}
                    </Table.Td>
                  </Table.Tr>
                ))}
                <Table.Tr className="forecast-section-row">
                  <Table.Th colSpan={5} scope="colgroup">
                    <Group justify="space-between" align="center" gap="xs" wrap="wrap">
                      <span>{t('Sakatat')}</span>
                      <Text span size="xs" fw={500} tt="none" c="dimmed" style={{ letterSpacing: 'normal' }}>
                        {t('Karkas dışı tahmini yan ürünler')}
                      </Text>
                    </Group>
                  </Table.Th>
                </Table.Tr>
                {offalParts.map((o) => (
                  <Table.Tr key={`offal-${o.key}`} className="forecast-offal-row">
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>{t(o.label)}</Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {num(o.kgLow, 3, 3)} – {num(o.kgHigh, 3, 3)} kg
                    </Table.Td>
                    <Table.Td ta="right" fw={600} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {num(o.kgMid, 3, 3)} kg
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {unitCost(o.salePrice)}
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      —
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </div>

        {footnoteWarnings.length > 0 && (
          <Stack gap={4}>
            {footnoteWarnings.map((w, i) => (
              <Text key={i} size="xs" c="dimmed">{w}</Text>
            ))}
          </Stack>
        )}
      </Stack>
    </Card>
  )
}
