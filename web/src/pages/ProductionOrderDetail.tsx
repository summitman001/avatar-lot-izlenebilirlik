import {
  ActionIcon, Alert, Anchor, Button, Card, Group, NumberInput, Select, SimpleGrid, Stack,
  Stepper, Text, TextInput, Timeline, Tooltip,
} from '@mantine/core'
import { Table } from '../components/Table'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader, SUMMARY_LIMIT } from '../components/Page'
import { AnomalyAlertsCard } from '../components/AnomalyAlerts'
import { LotLink } from '../components/LotLink'
import {
  ApiError, apiDelete, apiGet, apiPost, apiPut, type CostReportLine, type ExpenseGroup, type Item, type List, type Lot,
  type ProductionCostReport, type ProductionExpense, type ProductionOrder, type StockMovement,
} from '../lib/api'
import { toCents } from '../lib/cutting'
import { money, num, pct, qty, unitCost } from '../lib/format'
import { EXPENSE_CATEGORIES, EXPENSE_GROUP_LABEL, expenseCategoryLabel, modelLabel, warningLabel } from '../lib/messages'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

const STEPS: ProductionOrder['status'][] = ['draft', 'materials_sent', 'received', 'closed']
const STEP_LABEL: Record<ProductionOrder['status'], string> = {
  draft: 'Taslak', materials_sent: 'Sevk Edildi', received: 'Teslim Alındı', closed: 'Kapandı',
}
const MOVEMENT_LABEL: Record<string, string> = {
  send_to_producer: 'Üreticiye Sevk', transfer_in: 'Depo Girişi', transfer_out: 'Depo Çıkışı',
  production_consume: 'Üretimde Tüketim', production_in: 'Mamul Girişi',
}

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

export default function ProductionOrderDetail() {
  const { t } = useI18n()
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const orderQuery = useQuery({
    queryKey: ['production-order', id],
    queryFn: () => apiGet<ProductionOrder>(`/production-orders/${id}`),
    refetchInterval: 5_000,
  })
  const movementsQuery = useQuery({
    queryKey: ['production-order', id, 'movements'],
    queryFn: () => apiGet<List<StockMovement>>(`/production-orders/${id}/movements`),
    enabled: orderQuery.data?.status !== 'draft',
  })
  const expensesQuery = useQuery({
    queryKey: ['production-order', id, 'expenses'],
    queryFn: () => apiGet<List<ProductionExpense>>(`/production-orders/${id}/expenses`),
  })
  const costReportQuery = useQuery({
    queryKey: ['production-order', id, 'cost-report'],
    queryFn: () => apiGet<ProductionCostReport>(`/production-orders/${id}/cost-report`),
    enabled: orderQuery.data?.status === 'received' || orderQuery.data?.status === 'closed',
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['production-order', id] })
    qc.invalidateQueries({ queryKey: ['production-orders'] })
  }

  if (orderQuery.isLoading) return <HerdLoader />
  if (orderQuery.error) return <Alert color="red">{orderQuery.error.message}</Alert>
  const order = orderQuery.data!

  return (
    <Stack>
      <PageHeader mb="xs" title={order.order_no}
        eyebrow={<><Anchor component={Link} to="/dis-uretim" size="sm">{t('Dış Üretim')}</Anchor> · {order.product_item_name}</>}
        badges={order.warnings.map((w) => <StatusText key={w} color="gold">{warningLabel(w)}</StatusText>)} />

      <Stepper active={STEPS.indexOf(order.status)} size="sm">
        {STEPS.map((s) => <Stepper.Step key={s} label={t(STEP_LABEL[s])} />)}
      </Stepper>

      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <SummaryCard order={order} />
        {order.prediction && <PredictionCard prediction={order.prediction} />}
      </SimpleGrid>

      {order.status === 'draft' || order.status === 'materials_sent' ? (
        <SendMaterialsForm orderId={id} externalWarehouseId={order.external_warehouse_id} onDone={invalidate} />
      ) : null}

      {order.anomaly_alerts && (
        <AnomalyAlertsCard alerts={order.anomaly_alerts} queryKeysToInvalidate={[['production-order', id]]} />
      )}

      {order.inputs && order.inputs.length > 0 && <InputsTable order={order} />}

      {expensesQuery.error && <Alert color="red">{expensesQuery.error.message}</Alert>}
      {expensesQuery.data && (['producer', 'overhead'] as const).map((g) => (
        <ExpensesCard key={g} order={order} group={g} expenses={expensesQuery.data.items} onChanged={invalidate} />
      ))}

      {order.status === 'materials_sent' && <ReceiveForm orderId={id} onDone={invalidate} />}

      {order.status === 'received' && <CloseForm orderId={id} invoiceSet={!!order.service_invoice_no} onDone={invalidate} />}

      {costReportQuery.data && <CostReportCard report={costReportQuery.data} />}

      {movementsQuery.data && <MovementsTimeline movements={movementsQuery.data.items} />}
    </Stack>
  )
}

function SummaryCard({ order }: { order: ProductionOrder }) {
  const { t } = useI18n()
  return (
    <Card withBorder>
      <Stack gap="xs">
        <Group justify="space-between"><Text fw={500}>{t('Özet')}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Dış Üretici')}</Text><Text size="sm">{order.producer_supplier_name}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Dış Üretici Deposu')}</Text><Text size="sm">{order.external_warehouse_code}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Planlanan / Teslim Alınan')}</Text><Text size="sm">{qty(order.planned_qty)} / {qty(order.received_qty)} {t('adet')}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Hizmet Birim Fiyatı')}</Text><Text size="sm">{unitCost(order.service_unit_price)}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Hizmet Faturası')}</Text><Text size="sm">{order.service_invoice_no ?? '—'}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Çıktı Lotu')}</Text>
          <Text size="sm">{order.output_lot_id
            ? <LotLink lotId={order.output_lot_id} lotNo={order.output_lot_no ?? order.output_lot_id} />
            : '—'}</Text>
        </Group>
        {order.ekp_unit && (
          <>
            <Text ta="center" fw={700} size="xl" mt="xs">{t('EKP')} {unitCost(order.ekp_unit)}</Text>
            {order.sale_price && <Text ta="center" c="dimmed" size="sm">{t('VKP')} {unitCost(order.sale_price)}</Text>}
          </>
        )}
      </Stack>
    </Card>
  )
}

const STAGE_LABEL: Record<NonNullable<ProductionOrder['prediction']>['stage'], string> = {
  draft: 'taslak tahmini', materials_sent: 'sevk sonrası tahmini',
}

function PredictionCard({ prediction: p }: { prediction: NonNullable<ProductionOrder['prediction']> }) {
  const { t } = useI18n()
  return (
    <Card withBorder>
      <Stack gap="xs">
        <Group justify="space-between">
          <Text fw={500}>{t('Tahmin vs Gerçek')}</Text>
          <Group gap="xs">
            <StatusText>{t(STAGE_LABEL[p.stage])}</StatusText>
            <StatusText color="brand">{modelLabel(p.model_name)}</StatusText>
          </Group>
        </Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Beklenen Adet')}</Text><Text size="sm">{qty(p.predicted_delivered_qty)}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Gerçek Adet')}</Text><Text size="sm">{qty(p.actual_delivered_qty)}</Text></Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Adet Sapması')}</Text>
          <Text size="sm">{p.delivered_qty_error_abs ? `${qty(p.delivered_qty_error_abs)} (${pct(p.delivered_qty_error_pct)})` : '—'}</Text>
        </Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Beklenen EKP')}</Text>
          <Text size="sm">{unitCost(p.predicted_ekp_unit)}</Text>
        </Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('Gerçek EKP')}</Text>
          <Text size="sm">{unitCost(p.actual_ekp_unit)}</Text>
        </Group>
        <Group justify="space-between"><Text size="sm" c="dimmed">{t('EKP Sapması')}</Text>
          <Text size="sm">{p.ekp_error_abs ? `${unitCost(p.ekp_error_abs)} (${pct(p.ekp_error_pct)})` : '—'}</Text>
        </Group>
        <Text size="xs" c="dimmed">
          {t("Beklenen EKP hibrit bir tahmindir: ML'in fiziksel verim tahmini + kesin malzeme maliyeti (yalnızca hammaddeler sevk edildikten sonra hesaplanabilir).")}
        </Text>
      </Stack>
    </Card>
  )
}

function InputsTable({ order }: { order: ProductionOrder }) {
  const { t } = useI18n()
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Sevk Edilen Hammaddeler')}</Text>
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Lot</Table.Th><Table.Th>Ürün</Table.Th>
            <Table.Th ta="right">Sevk</Table.Th><Table.Th ta="right">Tüketilen</Table.Th>
            <Table.Th ta="right">İade</Table.Th><Table.Th ta="right">Birim Maliyet</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {order.inputs!.map((i) => (
            <Table.Tr key={i.id}>
              <Table.Td><LotLink lotId={i.lot_id} lotNo={i.lot_no} /></Table.Td>
              <Table.Td>{i.item_name}</Table.Td>
              <Table.Td ta="right">{qty(i.qty_sent)}</Table.Td>
              <Table.Td ta="right">{qty(i.qty_consumed)}</Table.Td>
              <Table.Td ta="right">{qty(i.qty_returned)}</Table.Td>
              <Table.Td ta="right">{unitCost(i.unit_cost_at_send)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Card>
  )
}

// Üretim Maliyeti (Herstellkosten) stok maliyetidir; Tam Maliyet (Selbstkosten) = + genel giderler, yalnızca rapordur.
// Faz 3 öncesi yanıtta (gider alanları yok) eski tek tablo görünür.
function CostReportCard({ report: r }: { report: ProductionCostReport }) {
  const { t } = useI18n()
  const faz3 = r.herstellkosten_total != null
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Maliyet Dökümü')}</Text>
      <Table mb="sm">
        <Table.Thead>
          <Table.Tr><Table.Th>Maliyet Unsuru</Table.Th><Table.Th ta="right">Miktar</Table.Th><Table.Th ta="right">Birim Fiyat</Table.Th><Table.Th ta="right">Tutar</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {faz3 && <SectionRow label={t('1. Üretim Maliyeti (Herstellkosten)')} />}
          <CostLines lines={r.lines} />
          {faz3 && <CostLines lines={r.producer_expense_lines ?? []} />}
          <TotalRow label={t(faz3 ? 'Üretim Maliyeti' : 'Toplam Maliyet')} total={r.herstellkosten_total ?? r.total_cost}
            perUnit={faz3 ? r.herstellkosten_display : undefined} />
          {faz3 && (
            <>
              <SectionRow label={t('2. Tam Maliyet (Selbstkosten)')} />
              <CostLines lines={r.overhead_lines ?? []} />
              <TotalRow label={t('Genel Giderler')} total={r.overhead_total} perUnit={r.overhead_display} muted />
              <TotalRow label={t('Tam Maliyet')} total={r.selbstkosten_total} perUnit={r.selbstkosten_display} />
            </>
          )}
        </Table.Tbody>
      </Table>
      {faz3 && (
        <Text size="xs" c="dimmed" mb="sm">
          {t('Mamul lotunun stok değeri üretim maliyetiyle tutulur. Genel giderler yalnızca tam maliyete girer, stok değerini değiştirmez.')}
        </Text>
      )}
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Stat label={t('EKP (birim)')} value={money(r.ekp_display)} />
        <Stat label={t('EKP (kg başına)')} value={unitCost(r.ekp_per_kg)} />
        <Stat label={t('Verim (girdi kg)')} value={pct(r.yield_input_pct)} />
        {faz3 ? <Stat label={t('Kuruma kaybı')} value={qty(r.drying_loss_kg, 'kg')} /> : <Stat label={t('Verim (et oranı)')} value={num(r.yield_meat_ratio)} />}
        <Stat label={t('Ciro')} value={money(r.revenue)} />
        {faz3 ? (
          <>
            <Stat label={t('Net kâr (tam maliyete göre)')} value={money(r.net_profit_total)} />
            <Stat label={t('Net marj')} value={pct(r.net_margin_pct)} />
          </>
        ) : (
          <>
            <Stat label={t('Brüt Kâr (toplam)')} value={money(r.gross_profit_total)} />
            <Stat label={t('Marj')} value={pct(r.margin_pct)} />
          </>
        )}
        <Stat label={t('Planlanan/Teslim Farkı')} value={pct(r.qty_variance_pct)} />
      </SimpleGrid>
    </Card>
  )
}

function CostLines({ lines }: { lines: CostReportLine[] }) {
  return lines.map((l, i) => (
    <Table.Tr key={`${l.label}-${i}`}>
      <Table.Td>{l.label}</Table.Td>
      <Table.Td ta="right">{qty(l.qty)}</Table.Td>
      <Table.Td ta="right">{unitCost(l.unit_price)}</Table.Td>
      <Table.Td ta="right">{money(l.amount)}</Table.Td>
    </Table.Tr>
  ))
}

function SectionRow({ label }: { label: string }) {
  return <Table.Tr><Table.Td colSpan={4} fw={700} pt="md">{label}</Table.Td></Table.Tr>
}

function TotalRow({ label, total, perUnit, muted }: { label: string; total?: string | null; perUnit?: string | null; muted?: boolean }) {
  const { t } = useI18n()
  return (
    <Table.Tr>
      <Table.Td colSpan={2} fw={muted ? 500 : 700}>{label}</Table.Td>
      <Table.Td ta="right" c="dimmed">{perUnit != null ? t('paket başı {value}', { value: money(perUnit) }) : ''}</Table.Td>
      <Table.Td ta="right" fw={muted ? 500 : 700}>{money(total)}</Table.Td>
    </Table.Tr>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={600}>{value}</Text>
    </div>
  )
}

function MovementsTimeline({ movements }: { movements: StockMovement[] }) {
  const { t, locale } = useI18n()
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Hareket Zaman Çizelgesi')}</Text>
      <Timeline bulletSize={14} lineWidth={2}>
        {movements.slice().reverse().map((m) => (
          <Timeline.Item key={m.id} title={<>{MOVEMENT_LABEL[m.movement_type] ? t(MOVEMENT_LABEL[m.movement_type]) : m.movement_type} — <LotLink lotId={m.lot_id} lotNo={m.lot_no} /></>}>
            <Text c="dimmed" size="sm">{t('{qty} kg/adet, birim maliyet {cost}', { qty: qty(m.qty), cost: unitCost(m.unit_cost) })}</Text>
            <Text size="xs" c="dimmed">{new Date(m.created_at).toLocaleString(locale)}</Text>
          </Timeline.Item>
        ))}
      </Timeline>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Giderler (Faz 3): üretici gideri teslimden sonra, genel gider kapanıştan sonra değişmez (sunucu 409 döner).
// ---------------------------------------------------------------------------

const EXPENSE_LOCKED: Record<ExpenseGroup, ProductionOrder['status'][]> = { producer: ['received', 'closed'], overhead: ['closed'] }
const EXPENSE_HELP: Record<ExpenseGroup, string> = {
  producer: 'Üreticinin faturaladığı baharat, bağırsak, ambalaj, etiket, işçilik gibi kalemler. Üretim maliyetine (stok maliyeti) girer.',
  overhead: 'Nakliye, depo, sipariş işleme, satış, yönetim gibi genel giderler. Yalnızca tam maliyete girer, stok değerini değiştirmez.',
}
const EXPENSE_LOCK_HINT: Record<ExpenseGroup, string> = {
  producer: 'Stok maliyeti kesinleştiği için kilitli: mamul teslim alındıktan sonra üretici gideri değiştirilemez.',
  overhead: 'Sipariş kapandığı için kilitli.',
}

function ExpensesCard({ order, group, expenses, onChanged }: {
  order: ProductionOrder; group: ExpenseGroup; expenses: ProductionExpense[]; onChanged: () => void
}) {
  const { t } = useI18n()
  const rows = expenses.filter((e) => e.expense_group === group)
  const locked = EXPENSE_LOCKED[group].includes(order.status)
  const [editing, setEditing] = useState<ProductionExpense | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState<number | ''>('')
  const reset = () => { setEditing(null); setCategory(null); setDescription(''); setAmount('') }
  const base = `/production-orders/${order.id}/expenses`

  const save = useMutation({
    mutationFn: () => {
      const body = {
        expense_group: group,
        category,
        // Açıklama veritabanında zorunlu; boş bırakılırsa kategorinin adı yazılır.
        description: description.trim() || expenseCategoryLabel(category!),
        amount: Number(amount).toFixed(2),
      }
      return editing ? apiPut<ProductionExpense>(`${base}/${editing.id}`, body) : apiPost<ProductionExpense>(base, body)
    },
    onSuccess: () => { reset(); onChanged() },
  })
  const remove = useMutation({ mutationFn: (id: string) => apiDelete(`${base}/${id}`), onSuccess: onChanged })
  const totalCents = rows.reduce((s, e) => s + toCents(e.amount), 0)
  const error = save.error ?? remove.error

  return (
    <Card withBorder>
      <Group justify="space-between" mb={4}>
        <Text fw={600}>{t(group === 'producer' ? 'Üretici Giderleri' : 'Genel Giderler')}</Text>
        <Text fw={600}>{money((totalCents / 100).toFixed(2))}</Text>
      </Group>
      <Text size="xs" c="dimmed" mb="sm">{t(EXPENSE_HELP[group])}</Text>
      {error && <Alert color="red" mb="sm">{err(error)}</Alert>}
      {rows.length > 0 && (
        <Table mb="sm">
          <Table.Thead>
            <Table.Tr><Table.Th>Kategori</Table.Th><Table.Th>Açıklama</Table.Th><Table.Th ta="right">Tutar</Table.Th>{!locked && <Table.Th />}</Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((e) => (
              <Table.Tr key={e.id} bg={editing?.id === e.id ? 'var(--mantine-color-default-hover)' : undefined}>
                <Table.Td>{expenseCategoryLabel(e.category)}</Table.Td>
                <Table.Td>{e.description}</Table.Td>
                <Table.Td ta="right">{money(e.amount)}</Table.Td>
                {!locked && (
                  <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                    <Button size="compact-xs" variant="subtle" onClick={() => {
                      setEditing(e); setCategory(e.category); setDescription(e.description); setAmount(Number(e.amount))
                    }}>{t('Düzenle')}</Button>
                    <ActionIcon color="red" variant="subtle" aria-label={t('{description} giderini sil', { description: e.description })} loading={remove.isPending && remove.variables === e.id}
                      onClick={() => remove.mutate(e.id)}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {locked ? (
        <Text size="sm" c="dimmed">{t(EXPENSE_LOCK_HINT[group])}</Text>
      ) : (
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <Select label={t('Kategori')} w={230} allowDeselect={false} placeholder={t('Seçin')}
            data={EXPENSE_CATEGORIES[group].map((c) => ({ ...c, label: t(c.label) }))} value={category} onChange={setCategory} />
          <TextInput label={t('Açıklama')} flex={1} placeholder={category ? expenseCategoryLabel(category) : t('ör. Baharat karışımı')}
            value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
          <NumberInput label={t('Tutar')} w={140} min={0} decimalScale={2} hideControls value={amount}
            onChange={(v) => setAmount(v === '' ? '' : Number(v))}
            rightSection={<Text size="xs" c="dimmed">€</Text>} rightSectionPointerEvents="none" />
          <Button variant="filled" loading={save.isPending} disabled={!category || amount === ''} onClick={() => save.mutate()}
            aria-label={editing ? t('{group} güncelle', { group: t(EXPENSE_GROUP_LABEL[group]) }) : t('{group} ekle', { group: t(EXPENSE_GROUP_LABEL[group]) })}>
            {editing ? t('Güncelle') : t('Ekle')}
          </Button>
          {editing && <Button onClick={reset}>{t('Vazgeç')}</Button>}
        </Group>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Formlar
// ---------------------------------------------------------------------------

function SendMaterialsForm({ orderId, externalWarehouseId, onDone }: { orderId: string; externalWarehouseId: string; onDone: () => void }) {
  const { t } = useI18n()
  const [lines, setLines] = useState<{ lotId: string; qty: number | '' }[]>([{ lotId: '', qty: '' }])
  const [formError, setFormError] = useState<string | null>(null)

  const lots = useQuery({
    queryKey: ['lots', 'active'],
    queryFn: () => apiGet<List<Lot>>('/lots', { status: 'active' }),
  })
  const items = useQuery({
    queryKey: ['items', 'summary'],
    queryFn: () => apiGet<List<Item>>('/items', { limit: String(SUMMARY_LIMIT) }),
  })
  // Hammadde kategorisi olmayan lotu sunucu reddeder (ör. Bütün Kuzu); parçalama çıktıları (kıyma, gulaş) kategorili gelir.
  const categoryOf = new Map(items.data?.items.map((i) => [i.id, i.material_category]) ?? [])

  const send = useMutation({
    mutationFn: () =>
      apiPost(`/production-orders/${orderId}/send-materials`, {
        lines: lines.filter((l) => l.lotId && l.qty !== '').map((l) => ({ lot_id: l.lotId, qty: String(l.qty) })),
      }),
    onSuccess: () => {
      setLines([{ lotId: '', qty: '' }])
      onDone()
    },
    onError: (e) => setFormError(err(e)),
  })

  const lotOptions = (lots.data?.items ?? [])
    .filter((l) => !items.data || categoryOf.get(l.item_id))
    .map((l) => ({
      value: l.id, label: t('{lotNo} — {name} ({qty} mevcut)', { lotNo: l.lot_no, name: l.item_name, qty: qty(l.qty_on_hand ?? '0', l.uom) }),
    }))

  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Hammadde Sevk Et')}{' '}
        <Text span c="dimmed" size="sm">({externalWarehouseId ? `→ ${t('dış üretici deposu')}` : ''})</Text>
      </Text>
      {formError && <Alert color="red" mb="sm">{formError}</Alert>}
      <Text size="xs" c="dimmed" mb="xs">{t("Yalnızca hammadde kategorisi tanımlı ürünlerin lotları listelenir (et, baharat, bağırsak…); kategori Ürünler'den verilir.")}</Text>
      <Stack gap="xs">
        {lines.map((line, idx) => (
          <Group key={idx} wrap="nowrap">
            <Select
              placeholder={t('Aktif lot seçin')}
              data={lotOptions}
              value={line.lotId}
              onChange={(v) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, lotId: v ?? '' } : l)))}
              style={{ flex: 1 }}
              searchable
            />
            <NumberInput
              placeholder={t('Miktar')}
              min={0}
              decimalScale={3}
              value={line.qty}
              onChange={(v) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, qty: v as number } : l)))}
              w={140}
            />
            <ActionIcon color="red" variant="subtle" onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))} disabled={lines.length === 1}>
              <IconTrash size={16} />
            </ActionIcon>
          </Group>
        ))}
        <Group justify="space-between">
          <Button variant="subtle" leftSection={<IconPlus size={16} />} onClick={() => setLines((ls) => [...ls, { lotId: '', qty: '' }])}>
            {t('Satır Ekle')}
          </Button>
          <Button variant="filled" loading={send.isPending} onClick={() => send.mutate()}>{t('Sevk Et')}</Button>
        </Group>
      </Stack>
    </Card>
  )
}

function ReceiveForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const { t } = useI18n()
  const [receivedQty, setReceivedQty] = useState<number | ''>('')
  const [outputLotNo, setOutputLotNo] = useState('')
  const [serviceInvoiceNo, setServiceInvoiceNo] = useState('')
  const [serviceInvoicedQty, setServiceInvoicedQty] = useState<number | ''>('')
  const [expiryDate, setExpiryDate] = useState('')
  const [actualWeight, setActualWeight] = useState<number | ''>('')
  const [formError, setFormError] = useState<string | null>(null)

  const receive = useMutation({
    mutationFn: () =>
      apiPost(`/production-orders/${orderId}/receive`, {
        received_qty: String(receivedQty),
        output_lot_no: outputLotNo || undefined,
        service_invoice_no: serviceInvoiceNo || undefined,
        service_invoiced_qty: serviceInvoicedQty === '' ? undefined : String(serviceInvoicedQty),
        expiry_date: expiryDate || undefined,
        actual_output_weight_kg: actualWeight === '' ? undefined : actualWeight.toFixed(3),
      }),
    onSuccess: onDone,
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Mamulü Teslim Al')}</Text>
      {formError && <Alert color="red" mb="sm">{formError}</Alert>}
      <Group grow mb="sm">
        <NumberInput label={t('Teslim Alınan Adet')} required min={0} decimalScale={3} value={receivedQty} onChange={(v) => setReceivedQty(v as number)} />
        <TextInput label={t('Çıktı Lot No (opsiyonel)')} placeholder="SUC-2026-NNN" value={outputLotNo} onChange={(e) => setOutputLotNo(e.currentTarget.value)} />
      </Group>
      <Group grow mb="sm" align="flex-start">
        <TextInput type="date" label={t('SKT / MHD')} description={t('Boşsa ürünün raf ömründen hesaplanır')}
          value={expiryDate} onChange={(e) => setExpiryDate(e.currentTarget.value)} />
        <NumberInput label={t('Tartılan toplam ağırlık (kg, opsiyonel)')} description={t('Boşsa adet × birim ağırlık sayılır')}
          min={0} decimalScale={3} value={actualWeight} onChange={(v) => setActualWeight(v === '' ? '' : Number(v))} />
      </Group>
      <Group grow mb="md">
        <TextInput label={t('Hizmet Fatura No (opsiyonel)')} value={serviceInvoiceNo} onChange={(e) => setServiceInvoiceNo(e.currentTarget.value)} />
        <NumberInput label={t('Faturalanan Adet (opsiyonel)')} min={0} decimalScale={3} value={serviceInvoicedQty} onChange={(v) => setServiceInvoicedQty(v as number)} />
      </Group>
      <Group justify="flex-end">
        <Button variant="filled" loading={receive.isPending} disabled={receivedQty === ''} onClick={() => receive.mutate()}>{t('Teslim Al')}</Button>
      </Group>
    </Card>
  )
}

function CloseForm({ orderId, invoiceSet, onDone }: { orderId: string; invoiceSet: boolean; onDone: () => void }) {
  const { t } = useI18n()
  const [serviceInvoiceNo, setServiceInvoiceNo] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const close = useMutation({
    mutationFn: () => apiPost(`/production-orders/${orderId}/close`, serviceInvoiceNo ? { service_invoice_no: serviceInvoiceNo } : undefined),
    onSuccess: onDone,
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Card withBorder>
      <Text fw={600} mb="sm">{t('Siparişi Kapat')}</Text>
      {formError && <Alert color="red" mb="sm">{formError}</Alert>}
      {!invoiceSet && (
        <TextInput
          label={t('Hizmet Fatura No (zorunlu — teslimde girilmedi)')}
          value={serviceInvoiceNo}
          onChange={(e) => setServiceInvoiceNo(e.currentTarget.value)}
          mb="sm"
        />
      )}
      <Group justify="flex-end">
        <Tooltip label={t('Fatura numarası olmadan kapatılamaz')} disabled={invoiceSet || !!serviceInvoiceNo}>
          <Button variant="filled" loading={close.isPending} disabled={!invoiceSet && !serviceInvoiceNo} onClick={() => close.mutate()}>
            {t('Kapat')}
          </Button>
        </Tooltip>
      </Group>
    </Card>
  )
}
