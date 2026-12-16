import {
  Alert, Card, Group, Loader, Paper, SimpleGrid, Stack, Text,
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
  OFF_DIAGRAM_PARTS, PART_LABEL, formatUnknownFieldsHint, isWastePart, scalePct, speciesText,
} from '../lib/animalIntake'
import {
  ApiError, apiGet,
  type AnimalIntake, type AnimalIntakeForecast, type ForecastPart, type IntakePartKey,
} from '../lib/api'
import { money, num, pct, unitCost } from '../lib/format'
import { CarcassDiagram } from './CarcassDiagram'
import { InlineSvg } from './InlineSvg'
import { StatusText } from './StatusText'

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
  // Şema ile tablo aynı parçayı birlikte vurgular.
  const [active, setActive] = useState<string | null>(null)
  const icons = intake.species === 'beef' ? BEEF_ICON : LAMB_ICON

  const { data, isLoading, error } = useIntakeForecast(intake)

  if (isLoading) {
    return (
      <Card withBorder>
        <Group gap="sm">
          <Loader size="sm" />
          <Text size="sm" c="dimmed">Parçalama tahmini hesaplanıyor…</Text>
        </Group>
      </Card>
    )
  }

  if (error) {
    if (error instanceof ApiError && error.status === 503) {
      return (
        <Alert color="gold" title="Parçalama Tahmini">
          Tahmin servisi şu an kullanılamıyor; fiş işlemleri çalışmaya devam eder.
        </Alert>
      )
    }
    return (
      <Alert color="red" title="Parçalama Tahmini">
        {error instanceof ApiError ? error.message : 'Tahmin yüklenemedi'}
      </Alert>
    )
  }

  const f = data!
  const partByKey = new Map<string, ForecastPart>(f.parts.map((p) => [p.part, p]))
  const profitMid = Number(f.totals.profit.mid)
  const isLivePreSlaughter = f.inputs.weight_basis === 'live' && f.dressing_ratio != null
  const SYNTHETIC_PREFIX = 'Model sentetik veriyle'
  const advisoryWarnings = f.warnings.filter((w) => !w.startsWith(SYNTHETIC_PREFIX))
  const footnoteWarnings = f.warnings.filter((w) => w.startsWith(SYNTHETIC_PREFIX))

  return (
    <Card withBorder>
      <Group justify="space-between" align="flex-start" mb="sm" gap="sm" wrap="wrap">
        <div>
          <Text fw={600} size="lg">Parçalama Tahmini</Text>
          <Text size="xs" c="dimmed">
            Kapsam %{scalePct(f.model.coverage)} · {f.model.name} v{f.model.version}
          </Text>
        </div>
        <Group gap="xs" wrap="wrap">
          {f.model.synthetic && (
            <StatusText>Sentetik veriyle eğitilmiş model</StatusText>
          )}
          <StatusText color="brand">
            Bu tedarikçiden {f.supplier_history.cutting} kapalı {intake.species === 'beef' ? 'dana' : 'koyun'} kesimi
          </StatusText>
          {f.unknown_fields.length > 0 && (
            <StatusText color="gold">{formatUnknownFieldsHint(f.unknown_fields)}</StatusText>
          )}
        </Group>
      </Group>

      {isLivePreSlaughter && f.dressing_ratio && (
        <Alert color="brand" variant="light" mb="md">
          Tahmini karkas {num(f.carcass.low, 1, 1)}–{num(f.carcass.high, 1, 1)} kg (randıman %{scalePct(f.dressing_ratio.low)}–{scalePct(f.dressing_ratio.high)})
        </Alert>
      )}

      {advisoryWarnings.map((w, i) => (
        <Alert key={i} color="gold" variant="light" mb="md" icon={<IconAlertTriangle size={16} />}>
          {w}
        </Alert>
      ))}

      <SimpleGrid cols={{ base: 2, md: 5 }} spacing="sm" mb="md">
        <Paper withBorder p="sm" radius="md">
          <Text size="xs" c="dimmed">Toplam maliyet</Text>
          <Text fz={20} fw={700}>{money(f.totals.total_cost)}</Text>
        </Paper>
        <Paper withBorder p="sm" radius="md">
          <Text size="xs" c="dimmed">Karkas kg maliyeti</Text>
          {isLivePreSlaughter ? (
            <>
              <Text fz={16} fw={700}>
                {unitCost(f.totals.effective_cost_per_kg.low)} – {unitCost(f.totals.effective_cost_per_kg.high)}
              </Text>
              <Text size="xs" c="dimmed">Orta: {unitCost(f.totals.effective_cost_per_kg.mid)}/kg</Text>
            </>
          ) : (
            <>
              <Text fz={20} fw={700}>{unitCost(f.totals.effective_cost_per_kg.mid)}</Text>
              {f.inputs.carcass_state === 'hot' && f.inputs.carcass_weight_kg && f.inputs.carcass_weight_cold_kg && (
                <Text size="xs" c="dimmed">
                  {num(f.inputs.carcass_weight_kg)} kg sıcak → {num(f.inputs.carcass_weight_cold_kg, 1, 3)} kg soğuk (-%2 soğuma firesi)
                </Text>
              )}
            </>
          )}
        </Paper>
        <Paper withBorder p="sm" radius="md">
          <Text size="xs" c="dimmed">Beklenen ciro</Text>
          <Text fz={20} fw={700}>{money(f.totals.revenue.mid)}</Text>
          <Text size="xs" c="dimmed">
            En kötü {money(f.totals.revenue.low)} – en iyi {money(f.totals.revenue.high)}
          </Text>
        </Paper>
        <Paper withBorder p="sm" radius="md">
          <Text size="xs" c="dimmed">Beklenen brüt kâr</Text>
          <Text fz={20} fw={700} c={profitMid >= 0 ? undefined : 'red'}>{money(f.totals.profit.mid)}</Text>
          <Text size="xs" c="dimmed">
            En kötü {money(f.totals.profit.low)} – en iyi {money(f.totals.profit.high)}
          </Text>
        </Paper>
        <Paper withBorder p="sm" radius="md">
          <Text size="xs" c="dimmed">Marj</Text>
          <Text fz={20} fw={700}>{pct(f.totals.margin_pct_mid)}</Text>
        </Paper>
      </SimpleGrid>

      <Stack gap="md">
        <Paper withBorder p="md" radius="md" className="carcass-panel">
          <div>
            <Text fz={26} fw={800} lh={1.1}>{speciesText(intake.species, intake.carcass_kind)}</Text>
            <Text size="sm" c="dimmed">
              {intake.species === 'beef'
                ? (intake.carcass_kind === 'boneless'
                  ? 'Kemiksiz karkastan parça başına beklenen et (kg)'
                  : 'Kemikli karkas alışından parçalanacak net et ve kemik/fire beklentisi (kg)')
                : 'Kemikli parçalama beklentisi — kemikli parçalar, kemiksiz kıyma ve fire (kg)'}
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
                    <Text fw={700} lh={1.2}>{PART_LABEL[k]}</Text>
                    <Text size="sm" c="dimmed">{num(p.kg_low, 1, 1)}–{num(p.kg_high, 1, 1)} kg</Text>
                  </div>
                </Group>
              )
            })}
          </Group>
        </Paper>

        <Table.ScrollContainer minWidth={560}>
          <Table striped highlightOnHover withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Parça</Table.Th>
                <Table.Th ta="right">Aralık (kg)</Table.Th>
                <Table.Th ta="right">Orta (kg)</Table.Th>
                <Table.Th ta="right">Satış €/kg</Table.Th>
                <Table.Th ta="right">Maliyet €/kg</Table.Th>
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
                      <Text span c="red" fw={500}>{PART_LABEL[p.part] ?? p.item_name}</Text>
                    ) : (
                      PART_LABEL[p.part] ?? p.item_name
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
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>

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
