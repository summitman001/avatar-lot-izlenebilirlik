import {
  Alert, Anchor, Badge, Button, Card, Group, List as MantineList, NumberInput, Progress, Select, SimpleGrid, Stack,
  Switch, Text, Tooltip,
} from '@mantine/core'
import { Table } from '../components/Table'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../components/Page'
import { AnomalyAlertsCard } from '../components/AnomalyAlerts'
import { LotLink } from '../components/LotLink'
import {
  ApiError, apiGet, apiPatch, apiPost, apiPut, type AppSettings, type CuttingAllocationMethod, type CuttingOrder,
  type CuttingOutputLine, type CuttingResult, type List, type StockMovement,
} from '../lib/api'
import { absorbDiff, autoFireKg, isSmallDiff, lineCents, sumKg, toCents } from '../lib/cutting'
import { money, num, pct, qty, unitCost } from '../lib/format'
import { ALLOCATION_METHOD_LABEL, warningLabel } from '../lib/messages'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

const DEFAULT_TOLERANCE_KG = 0.05
const NOWRAP = { whiteSpace: 'nowrap' } as const
const METHODS = Object.keys(ALLOCATION_METHOD_LABEL) as CuttingAllocationMethod[]

// Çoklu girişte toplam, satırlardan; eski (tek girişli) yanıtta emrin kendi ağırlığından.
const inputTotalKg = (o: CuttingOrder) =>
  o.inputs?.length ? sumKg(o.inputs.map((i) => Number(i.input_weight_kg))) : Number(o.input_weight_kg)

// Seçili yöntemin sonucu: Parti Sonucu kartı ve kapanış kilidi bundan okunur.
const selectedResult = (o: CuttingOrder): CuttingResult | null => o.allocation?.[o.allocation_method] ?? null

export default function CuttingOrderDetail() {
  const { t } = useI18n()
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const orderQuery = useQuery({
    queryKey: ['cutting-order', id],
    queryFn: () => apiGet<CuttingOrder>(`/cutting-orders/${id}`),
    refetchInterval: 5_000,
  })
  const movementsQuery = useQuery({
    queryKey: ['cutting-order', id, 'movements'],
    queryFn: () => apiGet<List<StockMovement>>(`/cutting-orders/${id}/movements`),
    enabled: orderQuery.data?.status === 'closed',
  })
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiGet<AppSettings>('/settings') })
  const toleranceKg = settings.data ? Number(settings.data.cutting_weight_tolerance_kg) : DEFAULT_TOLERANCE_KG

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['cutting-order', id] })
    qc.invalidateQueries({ queryKey: ['cutting-orders'] })
  }

  if (orderQuery.isLoading) return <HerdLoader />
  if (orderQuery.error) return <Alert color="red">{err(orderQuery.error)}</Alert>
  const order = orderQuery.data!
  const multi = (order.inputs?.length ?? 0) > 1

  return (
    <Stack>
      <PageHeader mb="xs" title={order.order_no}
        eyebrow={<><Anchor component={Link} to="/parcalama" size="sm">{t('Parçalama')}</Anchor> · {order.recipe_name} — {multi ? t('{count} giriş lotu', { count: order.inputs!.length }) : order.input_lot_no}</>}
        badges={<>
          <StatusText color={order.status === 'closed' ? 'brand' : 'gray'}>{order.status === 'closed' ? 'Kapandı' : 'Taslak'}</StatusText>
          {order.warnings.map((w) => <StatusText key={w} color="gold">{warningLabel(w)}</StatusText>)}
        </>} />

      <InputCard order={order} onChanged={invalidate} />

      {order.anomaly_alerts && (
        <AnomalyAlertsCard alerts={order.anomaly_alerts} queryKeysToInvalidate={[['cutting-order', id]]} />
      )}

      {order.outputs && (
        <OutputsForm order={order} onSaved={invalidate} />
      )}

      {order.balance_diff_kg != null && (
        <BalanceBar order={order} toleranceKg={toleranceKg} />
      )}

      <BatchResultCard order={order} />

      {order.allocation && <AllocationComparison order={order} />}

      {order.status === 'draft' && <CloseCard order={order} toleranceKg={toleranceKg} onDone={invalidate} />}

      {order.status === 'closed' && order.outputs && <OutputLotsCard order={order} />}

      {movementsQuery.data && <MovementsCard movements={movementsQuery.data.items} />}
    </Stack>
  )
}

function InputCard({ order, onChanged }: { order: CuttingOrder; onChanged: () => void }) {
  const { t } = useI18n()
  const inputs = order.inputs ?? []
  const totalKg = inputTotalKg(order)
  const patch = useMutation({
    mutationFn: (m: CuttingAllocationMethod) => apiPatch(`/cutting-orders/${order.id}`, { allocation_method: m }),
    onSuccess: onChanged,
  })
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Giriş')}</Text>
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        {inputs.length <= 1 && (
          <Stat label={t('Giriş Lotu')} value={<LotLink lotId={order.input_lot_id} lotNo={order.input_lot_no} />} />
        )}
        <Stat label={t(inputs.length > 1 ? 'Toplam Ağırlık' : 'Ağırlık')} value={qty(totalKg.toFixed(3), 'kg')} />
        <Stat label={t('Birim Maliyet')} value={`${unitCost(order.unit_cost_per_kg)}/kg`} />
        <div>
          <Text size="xs" c="dimmed">{t('Dağıtım Yöntemi')}</Text>
          {order.status === 'draft' ? (
            <Select size="xs" mt={2} w={200} allowDeselect={false} aria-label={t('Dağıtım yöntemi')}
              data={METHODS.map((m) => ({ value: m, label: t(ALLOCATION_METHOD_LABEL[m]) }))}
              value={patch.isPending ? patch.variables : order.allocation_method}
              disabled={patch.isPending}
              onChange={(v) => v && v !== order.allocation_method && patch.mutate(v as CuttingAllocationMethod)} />
          ) : (
            <Text fw={600}>{t(ALLOCATION_METHOD_LABEL[order.allocation_method])}</Text>
          )}
        </div>
        <Stat label={t('Hesaplanan Toplam')} value={money(order.computed_total_cost)} />
        <Stat label={t('Beyan Edilen Toplam')} value={money(order.declared_total_cost)} />
        <Stat label={t('Kullanılan Esas')} value={t(order.cost_basis_used === 'declared' ? 'Beyan edilen' : 'Hesaplanan')} />
        <Stat label={t('Toplam Maliyet (sabit)')} value={money(order.total_input_cost)} />
      </SimpleGrid>
      {patch.error && <Alert color="red" mt="sm">{err(patch.error)}</Alert>}
      {inputs.length > 1 && (
        <Table mt="md">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Giriş Lotu</Table.Th>
              <Table.Th>Ürün</Table.Th>
              <Table.Th ta="right">Ağırlık</Table.Th>
              <Table.Th ta="right">Birim Maliyet</Table.Th>
              <Table.Th ta="right">Maliyet</Table.Th>
              <Table.Th ta="right">Pay</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {inputs.map((i) => (
              <Table.Tr key={i.lot_id}>
                <Table.Td><LotLink lotId={i.lot_id} lotNo={i.lot_no} /></Table.Td>
                <Table.Td>{i.item_name}</Table.Td>
                <Table.Td ta="right">{qty(i.input_weight_kg, 'kg')}</Table.Td>
                <Table.Td ta="right">{unitCost(i.unit_cost)}/kg</Table.Td>
                <Table.Td ta="right">
                  {money(i.computed_cost)}
                  {i.declared_cost != null && <Text span size="xs" c="dimmed"> {t('(beyan {amount})', { amount: money(i.declared_cost) })}</Text>}
                </Table.Td>
                <Table.Td ta="right">{totalKg > 0 ? pct((Number(i.input_weight_kg) / totalKg * 100).toFixed(2)) : '—'}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {order.resolution_note && (
        <Text size="sm" c="dimmed" mt="sm">{t('Çözüm notu: {note}', { note: order.resolution_note })}</Text>
      )}
      {order.warnings.includes('MISMATCH_RESOLUTION_MISSING') && (
        <Alert color="gold" mt="sm">
          {t('Alış tutarı uyuşmazlığı çözümlenmemiş: bu emir oluşturulurken maliyet esası (cost_basis) ve not (resolution_note) verilmedi. Bu alanlar yalnızca emir oluşturulurken belirlenebilir — emri silip aynı lotla yeniden oluşturun.')}
        </Alert>
      )}
    </Card>
  )
}

function Stat({ label, value, c }: { label: string; value: React.ReactNode; c?: string }) {
  return (
    <div>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={600} c={c}>{value}</Text>
    </div>
  )
}

type Field = number | ''

function OutputsForm({ order, onSaved }: { order: CuttingOrder; onSaved: () => void }) {
  const { t } = useI18n()
  const outputs = order.outputs ?? []
  const [weights, setWeights] = useState<Record<string, Field>>({})
  const [costs, setCosts] = useState<Record<string, Field>>({})
  const [autoFire, setAutoFire] = useState(true)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    const w: Record<string, Field> = {}
    const c: Record<string, Field> = {}
    for (const o of outputs) {
      w[o.part_item_id] = o.actual_weight_kg != null ? Number(o.actual_weight_kg) : ''
      c[o.part_item_id] = o.manual_unit_cost != null ? Number(o.manual_unit_cost) : ''
    }
    setWeights(w)
    setCosts(c)
    // order.id degisince (farkli emir) sifirla; ayni emirde disaridan gelen guncellemeler kullanicinin
    // yazdigi degerleri ezmesin diye yalniz id bagimliligi kullanilir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id])

  const readOnly = order.status !== 'draft'
  const manual = order.allocation_method === 'manual'
  const hasPrediction = outputs.some((o) => o.predicted_weight_kg != null)

  // Otomatik fire: reçetedeki (ilk) fire satırı = toplam giriş − diğer parçalar; diğerlerinin hepsi girilince hesaplanır.
  const fireRow = outputs.find((o) => o.is_waste)
  const useAutoFire = autoFire && !readOnly && !!fireRow
  const others = outputs.filter((o) => o !== fireRow)
  const othersFilled = others.every((o) => weights[o.part_item_id] !== '' && weights[o.part_item_id] != null)
  const fireKg = useAutoFire && othersFilled
    ? autoFireKg(inputTotalKg(order), others.map((o) => Number(weights[o.part_item_id])))
    : null
  const weightOf = (o: CuttingOutputLine): Field =>
    useAutoFire && o === fireRow ? (fireKg ?? '') : (weights[o.part_item_id] ?? '')
  const overweight = fireKg != null && fireKg < 0

  // Elle dağıtım önizlemesi: satır tutarı round2(kg × birim maliyet); fark = alış maliyeti − toplam.
  const costRows = outputs.filter((o) => !o.is_waste)
  const cents = (o: CuttingOutputLine) => {
    const kg = weightOf(o)
    return kg === '' ? 0 : lineCents(kg, Number(costs[o.part_item_id] || 0))
  }
  const allocatedCents = costRows.reduce((s, o) => s + cents(o), 0)
  const diffCents = toCents(order.total_input_cost) - allocatedCents
  const diffOk = isSmallDiff(diffCents, toCents(order.total_input_cost))

  const save = useMutation({
    mutationFn: () =>
      apiPut(`/cutting-orders/${order.id}/outputs`, {
        outputs: outputs
          .filter((o) => weightOf(o) !== '')
          .map((o) => ({
            part_item_id: o.part_item_id,
            actual_weight_kg: Number(weightOf(o)).toFixed(3),
            manual_unit_cost: !o.is_waste && costs[o.part_item_id] !== '' && costs[o.part_item_id] != null
              ? Number(costs[o.part_item_id]).toFixed(4) : undefined,
          })),
      }),
    onSuccess: () => { setFormError(null); onSaved() },
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Card withBorder>
      <Group justify="space-between" mb="sm">
        <Text fw={600}>{t(manual ? 'Fiili Ağırlıklar ve Birim Maliyetler' : 'Fiili Ağırlıklar')}</Text>
        {fireRow && !readOnly && (
          <Switch label={t('Otomatik fire (giriş − diğer parçalar)')} checked={autoFire} onChange={(e) => setAutoFire(e.currentTarget.checked)} />
        )}
      </Group>
      {formError && <Alert color="red" mb="sm">{formError}</Alert>}
      {overweight && (
        <Alert color="red" mb="sm">
          {t('Parçaların toplamı giriş ağırlığını {qty} aşıyor; fire eksi olamaz. Ağırlıkları kontrol edin.', { qty: qty((-fireKg!).toFixed(3), 'kg') })}
        </Alert>
      )}
      <Table.ScrollContainer minWidth={manual ? 960 : 640} type="native">
        <Table filterable={false}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Parça</Table.Th>
              <Table.Th ta="right">Beklenen (reçete)</Table.Th>
              {hasPrediction && <Table.Th ta="right">ML Tahmini</Table.Th>}
              <Table.Th ta="right">Fiili</Table.Th>
              <Table.Th ta="right">Fark</Table.Th>
              {manual && <Table.Th ta="right">Birim Maliyet</Table.Th>}
              {manual && <Table.Th ta="right">Tutar</Table.Th>}
              {manual && !readOnly && <Table.Th />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {outputs.map((o) => {
              const actual = weightOf(o)
              const expected = Number(o.expected_weight_kg)
              const diff = actual === '' ? null : actual - expected
              const diffPct = diff != null && expected > 0 ? (diff / expected) * 100 : null
              const isAuto = useAutoFire && o === fireRow
              const kg = actual === '' ? 0 : actual
              return (
                <Table.Tr key={o.part_item_id}>
                  <Table.Td>
                    {o.part_item_name}
                    {o.is_waste && <Badge ml="xs" size="xs" color="gray" variant="outline">{t('fire · stoğa girmez')}</Badge>}
                    {o.is_by_product && <Badge ml="xs" size="xs" color="gray" variant="outline">{t('yan ürün')}</Badge>}
                  </Table.Td>
                  <Table.Td ta="right">{qty(o.expected_weight_kg, 'kg')}</Table.Td>
                  {hasPrediction && <Table.Td ta="right">{qty(o.predicted_weight_kg, 'kg')}</Table.Td>}
                  <Table.Td ta="right">
                    <NumberInput
                      disabled={readOnly || isAuto}
                      aria-label={t('{name} fiili ağırlık (kg)', { name: o.part_item_name })}
                      placeholder={isAuto ? t('otomatik') : undefined}
                      min={0}
                      decimalScale={3}
                      value={actual}
                      error={isAuto && overweight}
                      onChange={(v) => setWeights((w) => ({ ...w, [o.part_item_id]: v === '' ? '' : Number(v) }))}
                      w={120}
                      ml="auto"
                    />
                  </Table.Td>
                  <Table.Td ta="right" style={NOWRAP}>
                    {diff != null ? `${diff >= 0 ? '+' : ''}${qty(diff.toFixed(3), 'kg')}${diffPct != null ? ` (${pct(diffPct.toFixed(2))})` : ''}` : '—'}
                  </Table.Td>
                  {manual && (
                    <Table.Td ta="right">
                      {o.is_waste ? <Text size="sm" c="dimmed">{unitCost('0')}/kg</Text> : (
                        <NumberInput
                          disabled={readOnly}
                          aria-label={t('{name} birim maliyet (€/kg)', { name: o.part_item_name })}
                          min={0}
                          decimalScale={4}
                          hideControls
                          placeholder="0"
                          value={costs[o.part_item_id] ?? ''}
                          onChange={(v) => setCosts((c) => ({ ...c, [o.part_item_id]: v === '' ? '' : Number(v) }))}
                          rightSection={<Text size="xs" c="dimmed">€/kg</Text>}
                          rightSectionWidth={44}
                          rightSectionPointerEvents="none"
                          w={140}
                          ml="auto"
                        />
                      )}
                    </Table.Td>
                  )}
                  {manual && <Table.Td ta="right" style={NOWRAP}>{money((cents(o) / 100).toFixed(2))}</Table.Td>}
                  {manual && !readOnly && (
                    <Table.Td>
                      {!o.is_waste && diffCents !== 0 && kg > 0 && (
                        <Tooltip label={t('Kalan {amount} farkı bu parçanın birim maliyetine yükle', { amount: money((diffCents / 100).toFixed(2)) })}>
                          <Button size="compact-xs" aria-label={t('Kalan farkı bu parçaya yükle')}
                            onClick={() => setCosts((c) => ({ ...c, [o.part_item_id]: absorbDiff(kg, Number(c[o.part_item_id] || 0), diffCents) }))}>
                            {t('Farkı yükle')}
                          </Button>
                        </Tooltip>
                      )}
                    </Table.Td>
                  )}
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {manual && (
        <Group justify="flex-end" gap="lg" mt="sm">
          <Text size="sm">{t('Kalkülasyon:')} <b>{money((allocatedCents / 100).toFixed(2))}</b></Text>
          <Text size="sm">{t('Alış maliyeti:')} <b>{money(order.total_input_cost)}</b></Text>
          <Text size="sm" fw={700} c={diffOk ? 'green' : 'red'}>
            {t('Fark:')} {money((diffCents / 100).toFixed(2))}{diffOk ? ' ✓' : ''}
            {diffOk && diffCents !== 0 && ` ${t(readOnly ? '(parçalara dağıtıldı)' : '(kaydedince parçalara dağıtılır)')}`}
          </Text>
        </Group>
      )}
      {!readOnly && (
        <Group justify="flex-end" mt="sm">
          <Button variant="filled" loading={save.isPending} disabled={overweight} onClick={() => save.mutate()}>{t('Kaydet')}</Button>
        </Group>
      )}
    </Card>
  )
}

function BalanceBar({ order, toleranceKg }: { order: CuttingOrder; toleranceKg: number }) {
  const { t } = useI18n()
  const input = inputTotalKg(order)
  const diff = Number(order.balance_diff_kg ?? '0')
  const outputSum = input - diff
  const fill = input > 0 ? Math.min(100, Math.max(0, (outputSum / input) * 100)) : 0
  const ok = Math.abs(diff) <= toleranceKg + 1e-9
  return (
    <Card withBorder>
      <Group justify="space-between" mb="xs">
        <Text fw={500}>{t('Ağırlık Dengesi')}</Text>
        <Text size="sm" c={ok ? 'brand' : 'red'} fw={600}>
          {qty(outputSum.toFixed(3))} / {qty(input.toFixed(3), 'kg')} ({t('fark {diff}', { diff: qty(diff.toFixed(3), 'kg') })})
        </Text>
      </Group>
      <Progress value={fill} color={ok ? 'brand' : 'red'} size="lg" />
      {!ok && (
        <Text size="sm" c="red" mt="xs">
          {t('Denge tutmuyor (>{tol} kg fark), kapatılamaz. Tüm parçaların (fire dahil) fiili ağırlığını girin.', { tol: num(toleranceKg.toFixed(3), 3) })}
        </Text>
      )}
    </Card>
  )
}

// Seçili yöntemin sonucuyla partinin kârlılığı (sözleşme 3.1 metrikleri; Faz 3 öncesi yanıtta gizlenir).
function BatchResultCard({ order }: { order: CuttingOrder }) {
  const { t } = useI18n()
  const r = selectedResult(order)
  if (!r || r.total_sale_value == null) return null
  const loss = r.gross_profit != null && r.gross_profit.startsWith('-')
  return (
    <Card withBorder>
      <Group justify="space-between" mb="sm">
        <Text fw={600}>{t('Parti Sonucu')}</Text>
        <Text size="sm" c="dimmed">{t(ALLOCATION_METHOD_LABEL[order.allocation_method])}</Text>
      </Group>
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Stat label={t('Alış maliyeti')} value={money(r.total_input_cost)} />
        <Stat label={t('Satış değeri')} value={money(r.total_sale_value)} />
        <Stat label={t('Brüt kâr')} value={money(r.gross_profit)} c={loss ? 'red' : undefined} />
        <Stat label={t('Alışa göre kâr oranı')} value={pct(r.markup_pct)} c={loss ? 'red' : undefined} />
        <Stat label={t('Satışa göre marj')} value={pct(r.margin_pct)} />
        <Stat label={t('Verim')} value={<>{pct(r.yield_pct)} <Text span size="sm" c="dimmed" fw={400}>({t('{qty} satılabilir', { qty: qty(r.sellable_kg, 'kg') })})</Text></>} />
        <Stat label={t('Fire (stoğa girmez)')} value={<>{qty(r.fire_kg, 'kg')} <Text span size="sm" c="dimmed" fw={400}>({pct(r.fire_pct)})</Text></>} />
        <Stat label={t('Efektif satılabilir (kemiksiz) kg maliyeti')} value={r.effective_sellable_unit_cost != null ? `${unitCost(r.effective_sellable_unit_cost)}/kg` : '—'} />
      </SimpleGrid>
    </Card>
  )
}

function AllocationTable({ title, result }: { title: string; result: CuttingResult }) {
  const { t } = useI18n()
  const spread = result.total_allocated === result.total_input_cost
  return (
    <div>
      <Text fw={500} mb="xs">{title}</Text>
      {/* Üç yöntem yan yana dar sütunlarda durabilir: sayılar iki satıra kırılmasın. */}
      <Table horizontalSpacing="xs">
        <Table.Thead>
          <Table.Tr><Table.Th>Parça</Table.Th><Table.Th ta="right">kg</Table.Th><Table.Th ta="right">Dağıtılan</Table.Th><Table.Th ta="right">Birim</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {result.parts.map((p) => (
            <Table.Tr key={p.name}>
              <Table.Td>{p.name}</Table.Td>
              <Table.Td ta="right">{qty(p.kg)}</Table.Td>
              <Table.Td ta="right" style={NOWRAP}>{money(p.allocated_cost)}</Table.Td>
              <Table.Td ta="right" style={NOWRAP}>{unitCost(p.unit_cost)}/kg</Table.Td>
            </Table.Tr>
          ))}
          <Table.Tr>
            <Table.Td fw={700} colSpan={2}>{t('Toplam')}</Table.Td>
            <Table.Td ta="right" fw={700} style={NOWRAP}>{money(result.total_allocated)}</Table.Td>
            <Table.Td />
          </Table.Tr>
          {result.allocation_diff != null && toCents(result.allocation_diff) !== 0 && (
            <Table.Tr c={spread ? 'dimmed' : 'red'} fw={600}>
              <Table.Td colSpan={2}>{t(spread ? 'Kalkülasyon farkı (parçalara dağıtıldı)' : 'Dağıtılmayan fark')}</Table.Td>
              <Table.Td ta="right" style={NOWRAP}>{money(result.allocation_diff)}</Table.Td>
              <Table.Td />
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>
    </div>
  )
}

function AllocationComparison({ order }: { order: CuttingOrder }) {
  const { t } = useI18n()
  const shown = METHODS.filter((m) => order.allocation?.[m])
  return (
    <Card withBorder>
      <Group justify="space-between" mb="sm">
        <Text fw={500}>{t('Dağıtım Önizlemesi')}</Text>
        <Text size="sm" c="dimmed">{t('Dağıtılacak giriş maliyeti: {amount}', { amount: money(order.total_input_cost) })}</Text>
      </Group>
      <SimpleGrid cols={{ base: 1, md: shown.length > 2 ? 3 : 2 }}>
        {shown.map((m) => (
          <AllocationTable key={m} result={order.allocation![m]!}
            title={order.allocation_method === m ? t('{method} — seçili', { method: t(ALLOCATION_METHOD_LABEL[m]) }) : t(ALLOCATION_METHOD_LABEL[m])} />
        ))}
      </SimpleGrid>
    </Card>
  )
}

function CloseCard({ order, toleranceKg, onDone }: { order: CuttingOrder; toleranceKg: number; onDone: () => void }) {
  const { t } = useI18n()
  const [formError, setFormError] = useState<string | null>(null)
  const close = useMutation({
    mutationFn: () => apiPost(`/cutting-orders/${order.id}/close`),
    onSuccess: onDone,
    onError: (e) => setFormError(err(e)),
  })
  const result = selectedResult(order)
  const reasons = [...new Set([...order.warnings, ...(result?.warnings ?? [])])].map((w) => {
    if (w === 'WEIGHT_IMBALANCE') {
      return t('Ağırlık dengesi tutmuyor: parçaların toplamı girişten {diff} farklı (izin verilen {tol} kg). Eksik parçayı girin ya da otomatik fireyi açın.', {
        diff: qty(Math.abs(Number(order.balance_diff_kg ?? 0)).toFixed(3), 'kg'),
        tol: num(toleranceKg.toFixed(3), 3),
      })
    }
    if (w === 'ALLOCATION_TOTAL_MISMATCH') {
      return t('Elle girilen birim maliyetlerin toplamı alış maliyetini tutmuyor (fark {diff}). Bir parçada "Farkı yükle" ile farkı o parçanın birim maliyetine yükleyip kaydedin.', {
        diff: money(result?.allocation_diff),
      })
    }
    return warningLabel(w)
  })
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Emri Kapat')}</Text>
      {formError && <Alert color="red" mb="sm">{formError}</Alert>}
      {!order.closable && reasons.length === 0 && (
        <Text size="sm" c="dimmed" mb="sm">{t('Kapatmak için önce tüm parçaların fiili ağırlığını girip kaydedin.')}</Text>
      )}
      {!order.closable && reasons.length > 0 && (
        <Alert color="gold" mb="sm" title={t('Emir şu nedenlerle kapatılamıyor')}>
          <MantineList size="sm">{reasons.map((r) => <MantineList.Item key={r}>{r}</MantineList.Item>)}</MantineList>
        </Alert>
      )}
      <Group justify="flex-end">
        <Button variant="filled" loading={close.isPending} disabled={!order.closable} onClick={() => close.mutate()}>
          {t('Kapat')}
        </Button>
      </Group>
    </Card>
  )
}

function OutputLotsCard({ order }: { order: CuttingOrder }) {
  const { t } = useI18n()
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Oluşan Lotlar')}</Text>
      <Table>
        <Table.Thead>
          <Table.Tr><Table.Th>Parça</Table.Th><Table.Th>Lot</Table.Th><Table.Th ta="right">Ağırlık</Table.Th><Table.Th ta="right">Birim Maliyet</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(order.outputs ?? []).filter((o) => o.output_lot_id).map((o) => (
            <Table.Tr key={o.part_item_id}>
              <Table.Td>{o.part_item_name}</Table.Td>
              <Table.Td>{o.output_lot_no ? <LotLink lotId={o.output_lot_id} lotNo={o.output_lot_no} /> : '—'}</Table.Td>
              <Table.Td ta="right">{qty(o.actual_weight_kg, 'kg')}</Table.Td>
              <Table.Td ta="right">{unitCost(o.unit_cost)}/kg</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {(order.outputs ?? []).some((o) => o.is_waste) && (
        <Text size="xs" c="dimmed" mt="xs">{t('Fire satırı için lot oluşmaz; fire stoğa girmez ve maliyet almaz.')}</Text>
      )}
    </Card>
  )
}

const MOVEMENT_LABEL: Record<string, string> = { cutting_consume: 'Parçalamada Tüketim', cutting_in: 'Parça Girişi' }

function MovementsCard({ movements }: { movements: StockMovement[] }) {
  const { t } = useI18n()
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Stok Hareketleri')}</Text>
      <Table>
        <Table.Thead>
          <Table.Tr><Table.Th>Lot</Table.Th><Table.Th>Tür</Table.Th><Table.Th ta="right">Miktar</Table.Th><Table.Th ta="right">Birim Maliyet</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {movements.map((m) => (
            <Table.Tr key={m.id}>
              <Table.Td><LotLink lotId={m.lot_id} lotNo={m.lot_no} /></Table.Td>
              <Table.Td>{MOVEMENT_LABEL[m.movement_type] ? t(MOVEMENT_LABEL[m.movement_type]) : m.movement_type}</Table.Td>
              <Table.Td ta="right">{qty(m.qty)}</Table.Td>
              <Table.Td ta="right">{unitCost(m.unit_cost)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Card>
  )
}
