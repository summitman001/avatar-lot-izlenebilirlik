import {
  Alert, Badge, Card, Group, Loader, Paper, SimpleGrid, Stack, Table, Text, useComputedColorScheme,
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { PART_LABEL, formatUnknownFieldsHint, scalePct } from '../lib/animalIntake'
import {
  ApiError, apiGet,
  type AnimalIntake, type AnimalIntakeForecast, type CarcassRegionKey, type ForecastPart,
} from '../lib/api'
import { money, num, pct, qty, unitCost } from '../lib/format'

interface CarcassSchemaRegion {
  id: CarcassRegionKey
  label: string
  d: string
  labelAt: [number, number]
}

interface CarcassSchema {
  species: string
  viewBox: [number, number, number, number]
  outline: string
  regions: CarcassSchemaRegion[]
  decor: { d: string }[]
}

// Geçici dikdörtgen kasap şeması (Bölüm 9: Kişi 3'ün web/src/assets/carcass/lamb.json dosyası
// PR-2 ile main'e girince `import lamb from '../assets/carcass/lamb.json'` ile değiştirilir).
const TEMP_LAMB_SCHEMA: CarcassSchema = {
  species: 'lamb',
  viewBox: [0, 0, 640, 300],
  outline: 'M116 74 L548 74 Q568 74 568 96 L568 214 Q568 234 548 234 L116 234 Q96 234 96 214 L96 96 Q96 74 116 74 Z',
  regions: [
    { id: 'gerdan', label: 'Gerdan', d: 'M100 80 L194 80 L194 228 L100 228 Z', labelAt: [147, 150] },
    { id: 'kol', label: 'Kol', d: 'M198 80 L296 80 L296 228 L198 228 Z', labelAt: [247, 150] },
    { id: 'sirt', label: 'Sırt', d: 'M300 80 L446 80 L446 152 L300 152 Z', labelAt: [373, 114] },
    { id: 'kaburga', label: 'Kaburga', d: 'M300 156 L446 156 L446 228 L300 228 Z', labelAt: [373, 190] },
    { id: 'but', label: 'But', d: 'M450 80 L562 80 L562 228 L450 228 Z', labelAt: [506, 150] },
  ],
  decor: [
    { d: 'M52 110 L96 100 L96 168 L52 156 Q40 132 52 110 Z' },
    { d: 'M216 234 L238 234 L234 282 L216 282 Z' },
    { d: 'M504 234 L526 234 L522 282 L504 282 Z' },
  ],
}

// Bölgenin orta ağırlığına göre marka renginin tonunu seçer.
function regionTone(midKg: number, minKg: number, maxKg: number, dark: boolean): { fill: string; ink: string } {
  const ratio = maxKg > minKg ? (midKg - minKg) / (maxKg - minKg) : 0.5
  const lightShades = [1, 2, 3, 5, 7]
  // Koyu temada kart zaten siyah: ağır parça açık (kemik beyazı) tona gider.
  const darkShades = [6, 5, 4, 2, 0]
  const idx = Math.min(4, Math.max(0, Math.floor(ratio * 4.99)))
  const shade = dark ? darkShades[idx] : lightShades[idx]
  return {
    fill: `var(--mantine-color-brand-${shade})`,
    ink: shade >= 5 ? 'var(--mantine-color-white)' : 'var(--mantine-color-black)',
  }
}

export function IntakeForecast({ intake }: { intake: AnimalIntake }) {
  const scheme = useComputedColorScheme('light')
  const dark = scheme === 'dark'

  const { data, isLoading, error } = useQuery({
    queryKey: ['animal-intake-forecast', intake.id, intake.updated_at],
    queryFn: () => apiGet<AnimalIntakeForecast>(`/animal-intakes/${intake.id}/forecast`),
    retry: false,
  })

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
  const regionMids = TEMP_LAMB_SCHEMA.regions.map((r) => Number(partByKey.get(r.id)?.kg_mid ?? '0'))
  const minMid = Math.min(...regionMids)
  const maxMid = Math.max(...regionMids)
  const profitMid = Number(f.totals.profit.mid)
  const isLivePreSlaughter = f.inputs.weight_basis === 'live' && f.dressing_ratio != null
  const [vbX, vbY, vbW, vbH] = TEMP_LAMB_SCHEMA.viewBox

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
            <Badge color="gray" variant="light">Sentetik veriyle eğitilmiş model</Badge>
          )}
          <Badge color="brand" variant="light">
            Bu tedarikçiden {f.supplier_history.cutting} kesim
          </Badge>
          {f.unknown_fields.length > 0 && (
            <Badge color="gold" variant="light">{formatUnknownFieldsHint(f.unknown_fields)}</Badge>
          )}
        </Group>
      </Group>

      {isLivePreSlaughter && f.dressing_ratio && (
        <Alert color="brand" variant="light" mb="md">
          Tahmini karkas {num(f.carcass.low, 1, 1)}–{num(f.carcass.high, 1, 1)} kg (randıman %{scalePct(f.dressing_ratio.low)}–{scalePct(f.dressing_ratio.high)})
        </Alert>
      )}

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
            <Text fz={20} fw={700}>{unitCost(f.totals.effective_cost_per_kg.mid)}</Text>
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
        <Paper withBorder p="md" radius="md">
          <svg
            viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
            style={{ width: '100%', maxHeight: 260, display: 'block' }}
            role="img"
            aria-label="Kuzu karkas parçalama tahmini şeması"
          >
            {TEMP_LAMB_SCHEMA.decor.map((dec, idx) => (
              <path
                key={idx}
                d={dec.d}
                fill={dark ? 'var(--mantine-color-dark-5)' : 'var(--mantine-color-gray-2)'}
                stroke="var(--app-border)"
                strokeWidth={1.5}
              />
            ))}
            <path
              d={TEMP_LAMB_SCHEMA.outline}
              fill="none"
              stroke="var(--app-border)"
              strokeWidth={2}
            />
            {TEMP_LAMB_SCHEMA.regions.map((reg) => {
              const part = partByKey.get(reg.id)
              const tone = regionTone(Number(part?.kg_mid ?? '0'), minMid, maxMid, dark)
              const rangeLabel = part ? `${num(part.kg_low, 1, 1)}–${num(part.kg_high, 1, 1)} kg` : '—'
              return (
                <g key={reg.id}>
                  <path d={reg.d} fill={tone.fill} stroke="var(--mantine-color-body)" strokeWidth={2} />
                  <text
                    x={reg.labelAt[0]}
                    y={reg.labelAt[1] - 4}
                    textAnchor="middle"
                    fill={tone.ink}
                    fontSize={14}
                    fontWeight={700}
                  >
                    {reg.label}
                  </text>
                  <text
                    x={reg.labelAt[0]}
                    y={reg.labelAt[1] + 15}
                    textAnchor="middle"
                    fill={tone.ink}
                    fontSize={12}
                    fontWeight={500}
                  >
                    {rangeLabel}
                  </text>
                </g>
              )
            })}
          </svg>
          <Group gap="xs" justify="center" mt="xs">
            {(['kiyma', 'fire'] as const).map((k) => {
              const p = partByKey.get(k)
              if (!p) return null
              return (
                <Badge key={k} variant="light" color={k === 'fire' ? 'gray' : 'brand'}>
                  {PART_LABEL[k]}: {num(p.kg_low, 1, 1)}–{num(p.kg_high, 1, 1)} kg
                </Badge>
              )
            })}
          </Group>
        </Paper>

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
              <Table.Tr key={p.part}>
                <Table.Td>
                  {PART_LABEL[p.part] ?? p.item_name}
                  {p.part === 'fire' && <Badge ml="xs" size="xs" color="gray" variant="outline">fire</Badge>}
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {num(p.kg_low)} – {num(p.kg_high)} kg
                </Table.Td>
                <Table.Td ta="right" fw={600} style={{ whiteSpace: 'nowrap' }}>
                  {qty(p.kg_mid, 'kg')}
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {p.part === 'fire' ? '—' : unitCost(p.sale_price)}
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {p.part === 'fire' ? '—' : unitCost(p.cost_per_kg)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>

        {f.warnings.length > 0 && (
          <Stack gap={4}>
            {f.warnings.map((w, i) => (
              <Text key={i} size="xs" c="dimmed">{w}</Text>
            ))}
          </Stack>
        )}
      </Stack>
    </Card>
  )
}
