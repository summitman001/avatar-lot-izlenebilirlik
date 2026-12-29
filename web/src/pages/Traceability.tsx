import { Alert, Badge, Button, Card, Group, Loader, Modal, SimpleGrid, Stack, Tabs, Text, Textarea, TextInput, Title, Tooltip } from '@mantine/core'
import { Table } from '../components/Table'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { IconSearch } from '@tabler/icons-react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { LOT_STATUS, LotStatusBadge, RecallLink, isLotHeld, splitReason } from '../components/LotStatus'
import { LotLink } from '../components/LotLink'
import { PageHeader } from '../components/Page'
import { ModalFoot, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import {
  ApiError, apiGet, apiPost,
  type GenealogyResponse, type List, type Lot,
  type TraceBackwardResponse, type TraceForwardResponse,
} from '../lib/api'
import { qty, unitCost } from '../lib/format'
import { processLabel } from '../lib/messages'
import { DownstreamCell } from '../components/Downstream'
import { t, useI18n } from '../lib/i18n'

const NOWRAP = { whiteSpace: 'nowrap' } as const

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

const STATUS_COLOR: Record<string, string> = { active: 'brand', blocked: 'gold', recalled: 'red', consumed: 'gray' }

// GenealogyTree: react-flow yerine basit bir hiyerarşik görünüm -- düğümler seviyeye (negatif=yukarı
// hammadde, 0=kök, pozitif=aşağı mamul) göre satırlara dizilir; kenarlar altta miktar + işlem tipiyle listelenir.
function GenealogyTree({ data, onSelect, selectedLotId }: { data: GenealogyResponse; onSelect: (id: string) => void; selectedLotId: string }) {
  const { t } = useI18n()
  const byLevel = new Map<number, typeof data.nodes>()
  for (const n of data.nodes) {
    const list = byLevel.get(n.level) ?? []
    list.push(n)
    byLevel.set(n.level, list)
  }
  const levels = [...byLevel.keys()].sort((a, b) => a - b)
  const nodeByID = new Map(data.nodes.map((n) => [n.lot_id, n]))

  return (
    <Card withBorder>
      <Stack gap="sm">
        {levels.map((level) => (
          <Group key={level} gap="xs" wrap="wrap">
            <Text size="xs" c="dimmed" w={110}>
              {level < 0 ? t('Yukarı ({level})', { level }) : level === 0 ? t('Kök lot') : t('Aşağı (+{level})', { level })}
            </Text>
            {byLevel.get(level)!.map((n) => (
              <Tooltip key={n.lot_id} label={n.item_name}>
                <Badge
                  variant={n.lot_id === selectedLotId ? 'filled' : 'light'}
                  color={STATUS_COLOR[n.status] ?? 'gray'}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect(n.lot_id)}
                >
                  {n.lot_no}
                </Badge>
              </Tooltip>
            ))}
          </Group>
        ))}
      </Stack>
      {data.edges.length > 0 && (
        <Table mt="md" fz="xs">
          <Table.Thead>
            <Table.Tr><Table.Th>{t('Kaynak lot')}</Table.Th><Table.Th>{t('Hedef lot')}</Table.Th><Table.Th ta="right">{t('Miktar')}</Table.Th><Table.Th>{t('İşlem')}</Table.Th></Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.edges.map((e, i) => (
              <Table.Tr key={i}>
                <Table.Td><LotLink lotId={e.from_lot_id} lotNo={nodeByID.get(e.from_lot_id)?.lot_no ?? e.from_lot_id} /></Table.Td>
                <Table.Td><LotLink lotId={e.to_lot_id} lotNo={nodeByID.get(e.to_lot_id)?.lot_no ?? e.to_lot_id} /></Table.Td>
                <Table.Td ta="right">{qty(e.qty, e.uom)}</Table.Td>
                <Table.Td>{processLabel(e.process_type)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Card>
  )
}

function ForwardPanel({ data }: { data: TraceForwardResponse }) {
  const { t, locale } = useI18n()
  return (
    <Stack>
      <Card withBorder>
        <Text fw={600} mb="sm">{t('Etkilenen Lotlar ({count})', { count: data.summary.affected_lot_count })}</Text>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Lot')}</Table.Th><Table.Th>{t('Ürün')}</Table.Th><Table.Th ta="right">{t('Derinlik')}</Table.Th>
              <Table.Th ta="right">{t('Stokta kalan')}</Table.Th><Table.Th ta="right">{t('İade edilen')}</Table.Th><Table.Th>{t('Durum')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.nodes.map((n) => (
              <Table.Tr key={n.lot_id}>
                <Table.Td><LotLink lotId={n.lot_id} lotNo={n.lot_no} /></Table.Td>
                <Table.Td>{n.item_name}</Table.Td>
                <Table.Td ta="right">{n.depth}</Table.Td>
                <Table.Td ta="right">{qty(n.qty_on_hand_total, n.uom)}</Table.Td>
                <Table.Td ta="right">{qty(n.returned_qty, n.uom)}</Table.Td>
                <Table.Td><LotStatusBadge status={n.status as Lot['status']} /></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Müşteri Dağılımı')}</Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Müşteri')}</Table.Th><Table.Th ta="right">{t('Sevk edilen')}</Table.Th>
              <Table.Th ta="right">{t('İade edilen')}</Table.Th><Table.Th>{t('İkinci kademe dağıtım')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.summary.customers.map((c) => (
              <Table.Tr key={c.customer_id}>
                <Table.Td>{c.customer_name}</Table.Td>
                <Table.Td ta="right">{qty(c.qty_shipped)}</Table.Td>
                <Table.Td ta="right">{qty(c.qty_returned)}</Table.Td>
                <Table.Td>
                  <DownstreamCell known={c.downstream_known} note={c.downstream_note} entries={c.downstream ?? []} />
                </Table.Td>
              </Table.Tr>
            ))}
            {data.summary.customers.length === 0 && (
              <Table.Tr><Table.Td colSpan={4}><Text c="dimmed" size="sm">{t('Henüz satış/sevkiyat kaydı yok')}</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>

      {data.nodes.filter((n) => n.sales.length > 0 || n.shipments.length > 0).map((n) => (
        <Card withBorder key={n.lot_id}>
          <Text fw={600} mb="sm"><LotLink lotId={n.lot_id} lotNo={n.lot_no} /> — {t('Sevkiyat ve Satışlar')}</Text>
          {n.shipments.length > 0 && (
            <Table fz="sm" mb={n.sales.length > 0 ? 'md' : undefined}>
              <Table.Thead>
                <Table.Tr><Table.Th>{t('İrsaliye No')}</Table.Th><Table.Th>{t('Müşteri')}</Table.Th><Table.Th ta="right">{t('Miktar')}</Table.Th><Table.Th>{t('Sevk tarihi')}</Table.Th></Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {n.shipments.map((s, i) => (
                  <Table.Tr key={i}>
                    <Table.Td>{s.shipment_no}</Table.Td>
                    <Table.Td>{s.customer_name}</Table.Td>
                    <Table.Td ta="right">{qty(s.qty, n.uom)}</Table.Td>
                    <Table.Td>{new Date(s.shipped_at).toLocaleDateString(locale)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          {n.sales.length > 0 && <Table fz="sm">
            <Table.Thead>
              <Table.Tr><Table.Th>{t('Sipariş')}</Table.Th><Table.Th>{t('Müşteri')}</Table.Th><Table.Th ta="right">{t('Miktar')}</Table.Th><Table.Th>{t('Tarih')}</Table.Th><Table.Th></Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {n.sales.map((s, i) => (
                <Table.Tr key={i}>
                  <Table.Td>{s.order_no}</Table.Td>
                  <Table.Td>{s.customer_name}</Table.Td>
                  <Table.Td ta="right">{qty(s.qty)}</Table.Td>
                  <Table.Td>{new Date(s.sold_at).toLocaleDateString(locale)}</Table.Td>
                  <Table.Td>{s.recall_violation && <Badge color="red" variant="filled">{t('Bloke lot satışı')}</Badge>}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>}
        </Card>
      ))}
    </Stack>
  )
}

function BackwardPanel({ data }: { data: TraceBackwardResponse }) {
  const { t } = useI18n()
  return (
    <Card withBorder>
      <Text fw={600} mb="sm">
        {t('Hammadde Lotları ({raw}) — {suppliers} tedarikçi', { raw: data.summary.raw_lot_count, suppliers: data.summary.supplier_count })}
      </Text>
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('Lot')}</Table.Th><Table.Th>{t('Ürün')}</Table.Th><Table.Th>{t('Tedarikçi')}</Table.Th><Table.Th>{t('İletişim')}</Table.Th>
            <Table.Th>{t('Alış Fatura No')}</Table.Th><Table.Th>{t('Alış Belge No')}</Table.Th>
            <Table.Th ta="right">{t('Kullanılan miktar')}</Table.Th><Table.Th>{t('Parti tarihi')}</Table.Th><Table.Th>{t('İşlem / Sipariş')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.nodes.map((n) => (
            <Table.Tr key={n.lot_id}>
              <Table.Td style={NOWRAP}><LotLink lotId={n.lot_id} lotNo={n.lot_no} /></Table.Td>
              <Table.Td>{n.item_name}</Table.Td>
              <Table.Td>{n.supplier_name ?? '—'}</Table.Td>
              <Table.Td><Text size="xs">{[n.supplier_phone, n.supplier_email].filter(Boolean).join(' · ') || '—'}</Text></Table.Td>
              <Table.Td style={NOWRAP}>{n.purchase_invoice_no ?? '—'}</Table.Td>
              <Table.Td style={NOWRAP}>{n.purchase_doc_no ?? '—'}</Table.Td>
              <Table.Td ta="right">{qty(n.qty_used, n.uom)}</Table.Td>
              <Table.Td style={NOWRAP}>{n.received_or_produced_at}</Table.Td>
              <Table.Td style={NOWRAP}>{processLabel(n.process_type)}{n.order_no ? ` (${n.order_no})` : ''}</Table.Td>
            </Table.Tr>
          ))}
          {data.nodes.length === 0 && (
            <Table.Tr><Table.Td colSpan={9}><Text c="dimmed" size="sm">{t('Hammadde kaydı yok')}</Text></Table.Td></Table.Tr>
          )}
        </Table.Tbody>
      </Table>
    </Card>
  )
}

// Açılışta en yeni lotlar listelenir (sunucu sırası); yazdıkça 300 ms gecikmeyle lot no / ürün adına göre
// süzülür, buton gerekmez. Satıra tıklayınca o lotun izlemesi açılır.
function LotPicker({ initialQuery, onSelect }: { initialQuery: string; onSelect: (id: string) => void }) {
  const { t } = useI18n()
  const [q, setQ] = useState(initialQuery)
  const [debouncedQ] = useDebouncedValue(q.trim(), 300)
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['lot-suggest', debouncedQ, 'trace'],
    queryFn: () => apiGet<List<Lot>>('/lots', { q: debouncedQ, limit: '30' }),
    placeholderData: keepPreviousData,
  })
  return (
    <Stack gap="sm">
      <div>
        <TextInput radius="xl" size="md" leftSection={<IconSearch size={16} />} rightSection={isFetching ? <Loader size="xs" /> : null}
          placeholder={t('Lot no veya ürün adı yazın')} aria-label={t('Lot ara')} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        <Text size="xs" c="dimmed" mt={4} ml="md">{t('Örnek: ET-2026-001')}</Text>
      </div>
      {error && <Alert color="red">{err(error)}</Alert>}
      {isLoading && <HerdLoader compact />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Lot no')}</Table.Th><Table.Th>{t('Ürün')}</Table.Th><Table.Th>{t('Durum')}</Table.Th><Table.Th ta="right">{t('Kalan miktar')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.items.map((lot) => (
              <Table.Tr key={lot.id} onClick={() => onSelect(lot.id)} style={{ cursor: 'pointer' }}>
                <Table.Td fw={600}><LotLink lotId={lot.id} lotNo={lot.lot_no} /></Table.Td>
                <Table.Td>{lot.item_name}</Table.Td>
                <Table.Td><LotStatusBadge status={lot.status} /></Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{qty(lot.qty_on_hand ?? '0', lot.uom)}</Table.Td>
              </Table.Tr>
            ))}
            {data.items.length === 0 && (
              <Table.Tr><Table.Td colSpan={4}><Text c="dimmed" size="sm">{t('Bu aramayla eşleşen lot yok')}</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  )
}

// Seçili lotun özeti (lot detayı): durum, miktar, maliyet; bloke/geri çağrılmışsa sebebin tam metni ve
// ilgili geri çağırma kaydına link.
function LotInfoCard({ lotId }: { lotId: string }) {
  const { t } = useI18n()
  const { data: lot } = useQuery({ queryKey: ['lot', lotId], queryFn: () => apiGet<Lot>(`/lots/${lotId}`) })
  if (!lot) return null
  const reason = lot.blocked_reason ? splitReason(lot.blocked_reason) : null
  return (
    <Card withBorder>
      <SimpleGrid cols={{ base: 2, md: 5 }}>
        <div><Text size="xs" c="dimmed">{t('Ürün')}</Text><Text fw={600}>{lot.item_name}</Text></div>
        <div><Text size="xs" c="dimmed">{t('Durum')}</Text><LotStatusBadge status={lot.status} /></div>
        <div><Text size="xs" c="dimmed">{t('İlk miktar')}</Text><Text fw={600}>{qty(lot.initial_qty, lot.uom)}</Text></div>
        <div><Text size="xs" c="dimmed">{t('Eldeki miktar')}</Text><Text fw={600}>{qty(lot.qty_on_hand ?? '0', lot.uom)}</Text></div>
        <div><Text size="xs" c="dimmed">{t('Birim maliyet')}</Text><Text fw={600}>{unitCost(lot.unit_cost)}</Text></div>
      </SimpleGrid>
      {reason && isLotHeld(lot.status) && (
        <Alert color="red" variant="light" mt="md" title={t('{status}: satışa ve sevke kapalı', { status: t(LOT_STATUS[lot.status].label) })}>
          {reason.recallNo && <Text size="sm" mb={4}>{t('Geri çağırma kaydı:')} <RecallLink recallNo={reason.recallNo} /></Text>}
          <Text size="sm">{t('Sebep: {text}', { text: reason.text })}</Text>
        </Alert>
      )}
    </Card>
  )
}

export default function Traceability() {
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const selectedLotId = params.get('lot_id') ?? ''
  const [recallOpened, { open: openRecall, close: closeRecall }] = useDisclosure(false)
  const [reason, setReason] = useState('')
  const [recallError, setRecallError] = useState<string | null>(null)
  const qc = useQueryClient()

  const genealogyQuery = useQuery({
    queryKey: ['genealogy', selectedLotId],
    queryFn: () => apiGet<GenealogyResponse>(`/lots/${selectedLotId}/genealogy`),
    enabled: !!selectedLotId,
  })
  const forwardQuery = useQuery({
    queryKey: ['trace-forward', selectedLotId],
    queryFn: () => apiGet<TraceForwardResponse>(`/lots/${selectedLotId}/trace-forward`),
    enabled: !!selectedLotId,
  })
  const backwardQuery = useQuery({
    queryKey: ['trace-backward', selectedLotId],
    queryFn: () => apiGet<TraceBackwardResponse>(`/lots/${selectedLotId}/trace-backward`),
    enabled: !!selectedLotId,
  })

  const select = (lotId: string) => setParams({ lot_id: lotId })

  const createRecall = useMutation({
    mutationFn: () => apiPost<{ id: string }>('/recalls', { root_lot_id: selectedLotId, reason }),
    onSuccess: (rc) => {
      closeRecall()
      setReason('')
      qc.invalidateQueries({ queryKey: ['recalls'] })
      navigate(`/geri-cagirma/${rc.id}`)
    },
    onError: (e) => setRecallError(err(e)),
  })

  return (
    <Stack>
      <PageHeader mb="xs" eyebrow={t('Bir lotun nereden geldiğini ve nereye gittiğini izle')} title={t('İzlenebilirlik')} />
      {!selectedLotId && <LotPicker initialQuery={params.get('q') ?? ''} onSelect={select} />}

      {selectedLotId && (
        <>
          <Group justify="space-between">
            <Title order={4}>{genealogyQuery.data?.root_lot_no ?? '…'}</Title>
            <Group>
              <Button onClick={() => setParams({})}>{t('Aramaya dön')}</Button>
              <Button color="red" onClick={openRecall}>{t('Bu lottan geri çağırma başlat')}</Button>
            </Group>
          </Group>

          <LotInfoCard lotId={selectedLotId} />

          {genealogyQuery.error && <Alert color="red">{genealogyQuery.error.message}</Alert>}
          {genealogyQuery.isLoading && <HerdLoader />}
          {genealogyQuery.data && <GenealogyTree data={genealogyQuery.data} onSelect={select} selectedLotId={selectedLotId} />}

          <Tabs defaultValue="forward">
            <Tabs.List>
              <Tabs.Tab value="forward">{t('İleri İzleme')}</Tabs.Tab>
              <Tabs.Tab value="backward">{t('Geri İzleme')}</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="forward" pt="md">
              {forwardQuery.isLoading && <HerdLoader compact />}
              {forwardQuery.data && <ForwardPanel data={forwardQuery.data} />}
            </Tabs.Panel>
            <Tabs.Panel value="backward" pt="md">
              {backwardQuery.isLoading && <HerdLoader compact />}
              {backwardQuery.data && <BackwardPanel data={backwardQuery.data} />}
            </Tabs.Panel>
          </Tabs>
        </>
      )}

      <Modal opened={recallOpened} onClose={closeRecall} title={t('Geri Çağırma Başlat')} size={640}>
        <Stack gap="sm">
          {recallError && <Alert color="red">{recallError}</Alert>}
          <Text size="xs" c="dimmed">{t('Kök lot: {lotNo}', { lotNo: genealogyQuery.data?.root_lot_no ?? '' })}</Text>
          <Textarea {...required(t('Sebep'), !!reason)} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
          <ModalFoot>
            <Button onClick={closeRecall}>{t('Vazgeç')}</Button>
            <Button variant="filled" color="red" loading={createRecall.isPending} disabled={!reason} onClick={() => createRecall.mutate()}>
              {t('Başlat')}
            </Button>
          </ModalFoot>
        </Stack>
      </Modal>
    </Stack>
  )
}
