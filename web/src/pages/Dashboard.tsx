// Özet pano: mevcut uç noktalardan beslenen kartlar. Yeni iş hesabı yoktur; API'den geleni gösterir,
// yalnızca satış tutarlarını güne göre toplar. Açık anomali özeti docs/anomaly-integration.md; diğerleri
// ilgili sayfanın kendi uç noktasıdır (recalls/sales-orders/lots/production-orders/anomaly-alerts).
import { ActionIcon, Alert, Box, Button, Card, Group, Loader, SimpleGrid, Stack, Text } from '@mantine/core'
import { Table } from '../components/Table'
import { IconArrowUpRight, IconRoute, IconTruckDelivery } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SeverityBadge } from '../components/AnomalyAlerts'
import { dailySeries, eur, PageHeader, StatCard, StatGrid } from '../components/Page'
import {
  ApiError, apiGet, type AnomalyAlert, type AnomalyAlertSummary, type List,
  type Lot, type ProductionOrder, type Recall, type SalesOrder,
} from '../lib/api'
import { alertTypeLabel, humanizeMessage } from '../lib/messages'
import { STATUS as PRODUCTION_STATUS } from './ProductionOrders'
import { StatusText } from '../components/StatusText'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Bilinmeyen hata'
}

const SALES_DAYS = 30
const SALES_LIMIT = 1000 // backend MaxLimit

// UTC gün (YYYY-MM-DD); backend'in from/to filtresiyle aynı gün sınırı.
function utcDay(offsetDays = 0): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}

const shortDate = (day: string) =>
  new Date(day).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' })

// Noktalar arası yumuşak eğri; kontrol noktaları yatay olduğu için tepe/çukur aşımı yapmaz.
function smoothPath(values: number[], w: number, h: number, max: number): string {
  const x = (i: number) => (values.length > 1 ? (i / (values.length - 1)) * w : 0)
  const y = (v: number) => h - (v / max) * h
  let d = `M${x(0)},${y(values[0])}`
  for (let i = 1; i < values.length; i++) {
    const mx = (x(i - 1) + x(i)) / 2
    d += ` C${mx},${y(values[i - 1])} ${mx},${y(values[i])} ${x(i)},${y(values[i])}`
  }
  return d
}

// Sayfadaki tek ana sayı açılışta bir kez sayarak gelir; azaltılmış hareket tercihinde doğrudan son değer görünür.
function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(value)
    const start = performance.now()
    let raf = requestAnimationFrame(function tick(now) {
      const p = Math.min(1, (now - start) / 900)
      setShown(value * (1 - (1 - p) ** 3))
      if (p < 1) raf = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{format(shown)}</>
}

const CHART_H = 220

// Son 30 günün günlük satış tutarı: tek seri alan grafiği, üzerine gelince gün/tutar gösterir.
function SalesChart({ days, totals }: { days: string[]; totals: number[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(...totals) * 1.1
  const line = smoothPath(totals, 1000, CHART_H, max)
  const pct = (i: number) => (i / (totals.length - 1)) * 100
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - r.left) / r.width) * (totals.length - 1))
    setHover(Math.min(totals.length - 1, Math.max(0, i)))
  }
  const ticks = [0, 7, 14, 21, days.length - 1]
  return (
    <Group align="stretch" gap="xs" wrap="nowrap">
      <Stack justify="space-between" w={72} h={CHART_H} style={{ flexShrink: 0 }}>
        {[max, max / 2, 0].map((v) => (
          <Text key={v} size="xs" c="dimmed" ta="right" lh={1}>{eur(v)}</Text>
        ))}
      </Stack>
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Box
          pos="relative"
          h={CHART_H}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label={`Son ${days.length} gün satış; toplam ${eur(totals.reduce((a, b) => a + b, 0))}`}
        >
          <svg width="100%" height={CHART_H} viewBox={`0 0 1000 ${CHART_H}`} preserveAspectRatio="none" style={{ display: 'block' }}>
            {[0, CHART_H / 2, CHART_H].map((y) => (
              <line key={y} x1={0} x2={1000} y1={y} y2={y} stroke="var(--app-border)" vectorEffect="non-scaling-stroke" />
            ))}
            <g className="chart-draw">
              <path d={`${line} L1000 ${CHART_H} L0 ${CHART_H} Z`} fill="var(--mantine-color-gold-6)" fillOpacity={0.08} />
              <path d={line} fill="none" stroke="var(--mantine-color-gold-6)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </g>
            {hover != null && (
              <line x1={pct(hover) * 10} x2={pct(hover) * 10} y1={0} y2={CHART_H} stroke="var(--mantine-color-dimmed)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {hover != null && (
            <>
              <Box
                pos="absolute"
                w={10}
                h={10}
                style={{
                  left: `${pct(hover)}%`, top: CHART_H - (totals[hover] / max) * CHART_H,
                  transform: 'translate(-50%, -50%)', borderRadius: 99,
                  background: 'var(--mantine-color-gold-6)', border: '2px solid var(--mantine-color-body)',
                }}
              />
              <Card
                withBorder
                shadow="md"
                padding="xs"
                radius="md"
                pos="absolute"
                style={{
                  top: 8, left: `${pct(hover)}%`, pointerEvents: 'none', whiteSpace: 'nowrap',
                  transform: `translateX(${pct(hover) > 70 ? 'calc(-100% - 12px)' : '12px'})`,
                }}
              >
                <Text size="xs" c="dimmed">{shortDate(days[hover])}</Text>
                <Text size="sm" fw={700}>{eur(totals[hover])}</Text>
              </Card>
            </>
          )}
        </Box>
        <Box pos="relative" h={20} mt={6}>
          {ticks.map((i) => (
            <Text
              key={i}
              size="xs"
              c="dimmed"
              pos="absolute"
              style={{ left: `${pct(i)}%`, whiteSpace: 'nowrap', transform: i === 0 ? undefined : i === days.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}
            >
              {shortDate(days[i])}
            </Text>
          ))}
        </Box>
      </Box>
    </Group>
  )
}

function CardTitle({ title, sub, to }: { title: string; sub?: string; to: string }) {
  return (
    <Group justify="space-between" align="flex-start" mb="md" wrap="nowrap">
      <div>
        <Text fw={600}>{title}</Text>
        {sub && <Text size="xs" c="dimmed">{sub}</Text>}
      </div>
      <ActionIcon component={Link} to={to} size={32} aria-label={`${title}: tümü`}>
        <IconArrowUpRight size={16} />
      </ActionIcon>
    </Group>
  )
}

export default function Dashboard() {
  const alertSummary = useQuery({
    queryKey: ['anomaly-alert-summary'],
    queryFn: () => apiGet<AnomalyAlertSummary>('/anomaly-alerts/summary'),
    refetchInterval: 15_000,
  })
  const recalls = useQuery({
    queryKey: ['recalls', 'dashboard'],
    queryFn: () => apiGet<List<Recall>>('/recalls', { limit: '1000' }),
  })
  const sales = useQuery({
    queryKey: ['sales-orders', 'dashboard', SALES_DAYS],
    queryFn: () => apiGet<List<SalesOrder>>('/sales-orders', {
      from: utcDay(1 - SALES_DAYS), to: utcDay(), limit: String(SALES_LIMIT),
    }),
  })
  const blockedLots = useQuery({
    queryKey: ['lots', 'dashboard', 'blocked'],
    queryFn: () => apiGet<List<Lot>>('/lots', { status: 'blocked', limit: '1000' }),
  })
  const recalledLots = useQuery({
    queryKey: ['lots', 'dashboard', 'recalled'],
    queryFn: () => apiGet<List<Lot>>('/lots', { status: 'recalled', limit: '1000' }),
  })
  const lastProduction = useQuery({
    queryKey: ['production-orders', 'dashboard'],
    queryFn: () => apiGet<List<ProductionOrder>>('/production-orders', { limit: '5' }),
  })
  const lastAlerts = useQuery({
    queryKey: ['anomaly-alerts', 'dashboard'],
    queryFn: () => apiGet<List<AnomalyAlert>>('/anomaly-alerts', { limit: '5' }),
  })

  const openRecalls = recalls.data?.items.filter((r) => r.status === 'open')
  const openRecallCount = openRecalls?.length
  const pendingCustomers = openRecalls?.reduce((sum, r) => sum + r.pending_customer_count, 0)
  // Geri çağrılan lotlar da satışa kapalıdır (Android'in blocked_lot_ids listesiyle aynı kapsam).
  const recalledCount = recalledLots.data?.items.length
  const blockedCount = blockedLots.data && recalledLots.data
    ? blockedLots.data.items.length + recalledLots.data.items.length
    : undefined
  const blockedLoading = { isLoading: blockedLots.isLoading || recalledLots.isLoading }

  const days = Array.from({ length: SALES_DAYS }, (_, i) => utcDay(i + 1 - SALES_DAYS))
  const byDay = new Map(days.map((d) => [d, 0]))
  let todaysOrders = 0
  for (const o of sales.data?.items ?? []) {
    const d = new Date(o.sold_at).toISOString().slice(0, 10)
    if (byDay.has(d)) byDay.set(d, byDay.get(d)! + Number(o.total_amount))
    if (d === days[days.length - 1]) todaysOrders++
  }
  const totals = days.map((d) => byDay.get(d)!)
  const todaysTotal = totals[totals.length - 1]
  const yesterdaysTotal = totals[totals.length - 2]
  const periodTotal = totals.reduce((a, b) => a + b, 0)
  // Liste en yeni siparişten başlar; limit dolduysa yalnız en eski günler eksik kalır.
  const truncated = sales.data?.items.length === SALES_LIMIT

  const dash = (q: { isLoading: boolean }, v: ReactNode) => (q.isLoading ? '…' : v ?? '—')

  const a = alertSummary.data

  return (
    <Stack gap="lg">
      <PageHeader
        mb="xs"
        eyebrow={new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        title="Genel Bakış"
        actions={<>
          <Button component={Link} to="/alislar" leftSection={<IconTruckDelivery size={16} />}>Alış girişi</Button>
          <Button component={Link} to="/izlenebilirlik" leftSection={<IconRoute size={16} />}>Lot izle</Button>
        </>}
      />

      <StatGrid cols={3}>
        <StatCard
          to={recalledCount ? '/lotlar?status=recalled' : '/lotlar?status=blocked'}
          label="Bloke Lot"
          value={dash(blockedLoading, blockedCount)}
          valueColor={blockedCount ? 'gold' : undefined}
          tone="gold"
          sub={recalledCount ? `${recalledCount} geri çağrılan · satışa kapalı` : 'Satışa ve sevke kapalı'}
          series={
            blockedLots.data && recalledLots.data
              ? dailySeries([...blockedLots.data.items, ...recalledLots.data.items], (l) => l.received_or_produced_at)
              : undefined
          }
        />
        <StatCard
          to="/geri-cagirma"
          label="Aktif Geri Çağırma"
          value={dash(recalls, openRecallCount)}
          valueColor={openRecallCount ? 'red' : undefined}
          tone="red"
          sub={pendingCustomers ? `${pendingCustomers} müşteri aranmayı bekliyor` : 'Aranmayı bekleyen müşteri yok'}
          series={dailySeries(openRecalls, (r) => r.created_at)}
        />
        <StatCard
          to="/uyarilar"
          label="Açık Anomali Uyarısı"
          value={dash(alertSummary, a?.total)}
          valueColor={a?.critical ? 'red' : undefined}
          tone={a?.critical ? 'red' : 'brand'}
          sub={a ? `${a.critical} kritik · ${a.warning} uyarı · ${a.info} bilgi` : '—'}
          segments={
            a
              ? [
                  { label: 'Kritik', value: a.critical, color: 'red' },
                  { label: 'Uyarı', value: a.warning, color: 'gold' },
                  { label: 'Bilgi', value: a.info, color: 'gray' },
                ]
              : undefined
          }
        />
      </StatGrid>
      {(sales.error || recalls.error || blockedLots.error || recalledLots.error || alertSummary.error) && (
        <Alert color="red">{err(sales.error ?? recalls.error ?? blockedLots.error ?? recalledLots.error ?? alertSummary.error)}</Alert>
      )}

      <Card withBorder>
        <CardTitle
          title="Satış Tutarı"
          sub={`Son ${SALES_DAYS} gün, günlük${truncated ? ` · son ${SALES_LIMIT} siparişe göre` : ''}`}
          to="/satis-sevkiyat"
        />
        {sales.isLoading && <Loader size="sm" />}
        {sales.data && (periodTotal > 0 ? (
          <>
            <Group align="baseline" gap="md" mb="md">
              <Text fz={28} fw={700} lh={1}><CountUp value={periodTotal} format={eur} /></Text>
              <Text size="sm" c="dimmed">
                Bugün {eur(todaysTotal)} ({todaysOrders} sipariş) · Dün {eur(yesterdaysTotal)}
              </Text>
            </Group>
            <SalesChart days={days} totals={totals} />
          </>
        ) : <Text size="sm" c="dimmed">Son {SALES_DAYS} günde satış yok.</Text>)}
      </Card>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <Card withBorder>
          <CardTitle title="Son Üretim Emirleri" to="/dis-uretim" />
          {lastProduction.error && <Alert color="red">{err(lastProduction.error)}</Alert>}
          {lastProduction.isLoading && <Loader size="sm" />}
          {lastProduction.data && (
            <Table highlightOnHover>
              <Table.Tbody>
                {lastProduction.data.items.map((o) => (
                  <Table.Tr key={o.id}>
                    <Table.Td><Link to={`/dis-uretim/${o.id}`}>{o.order_no}</Link></Table.Td>
                    <Table.Td>{o.product_item_name}</Table.Td>
                    <Table.Td>
                      <StatusText color={PRODUCTION_STATUS[o.status].color}>{PRODUCTION_STATUS[o.status].label}</StatusText>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {lastProduction.data.items.length === 0 && (
                  <Table.Tr><Table.Td c="dimmed">Henüz üretim emri yok.</Table.Td></Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          )}
        </Card>

        <Card withBorder>
          <CardTitle title="Son Uyarılar" to="/uyarilar" />
          {lastAlerts.error && <Alert color="red">{err(lastAlerts.error)}</Alert>}
          {lastAlerts.isLoading && <Loader size="sm" />}
          {lastAlerts.data && (
            <Table highlightOnHover>
              <Table.Tbody>
                {lastAlerts.data.items.map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td><SeverityBadge severity={a.severity} /></Table.Td>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>{alertTypeLabel(a.alert_type)}</Table.Td>
                    <Table.Td><Text size="sm" lineClamp={1}>{humanizeMessage(a.message)}</Text></Table.Td>
                  </Table.Tr>
                ))}
                {lastAlerts.data.items.length === 0 && (
                  <Table.Tr><Table.Td c="dimmed">Henüz uyarı yok.</Table.Td></Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          )}
        </Card>
      </SimpleGrid>
    </Stack>
  )
}
