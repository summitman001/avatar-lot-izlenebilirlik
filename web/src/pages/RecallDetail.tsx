import { Alert, Anchor, Badge, Button, Card, Select, Stack, Text } from '@mantine/core'
import { Table } from '../components/Table'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { IconDownload, IconSend } from '@tabler/icons-react'
import { Link, useParams } from 'react-router-dom'
import { DownstreamCell, DownstreamModal, type DownstreamTarget } from '../components/Downstream'
import { PageHeader } from '../components/Page'
import { LotLink } from '../components/LotLink'
import { RecallAutoNotifyModal, RecallNotifyToast, type AutoNotifyResult } from '../components/RecallAutoNotifyModal'
import { API_URL, ApiError, apiGet, apiPatch, apiPost, type Recall } from '../lib/api'
import { qty } from '../lib/format'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

const NOWRAP = { whiteSpace: 'nowrap' } as const

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

const CONTACT_LABEL: Record<string, string> = { pending: 'Bekliyor', contacted: 'İletişime geçildi', confirmed: 'Onaylandı' }

export default function RecallDetail() {
  const { t } = useI18n()
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const [closeError, setCloseError] = useState<string | null>(null)
  const [downstreamTarget, setDownstreamTarget] = useState<DownstreamTarget | null>(null)
  const [autoNotifyOpen, setAutoNotifyOpen] = useState(false)
  const [notifyResult, setNotifyResult] = useState<AutoNotifyResult | null>(null)
  const autoNotifyBtnRef = useRef<HTMLButtonElement>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['recall', id],
    queryFn: () => apiGet<Recall>(`/recalls/${id}`),
  })
  const invalidate = () => qc.invalidateQueries({ queryKey: ['recall', id] })

  const patchCustomer = useMutation({
    mutationFn: (v: { recallCustomerId: string; contact_status: string }) =>
      apiPatch(`/recalls/${id}/customers/${v.recallCustomerId}`, { contact_status: v.contact_status }),
    onSuccess: invalidate,
  })
  const closeRecall = useMutation({
    mutationFn: () => apiPost(`/recalls/${id}/close`),
    onSuccess: invalidate,
    onError: (e) => setCloseError(err(e)),
  })
  const reopenRecall = useMutation({
    mutationFn: () => apiPost(`/recalls/${id}/reopen`),
    onSuccess: invalidate,
  })

  if (isLoading) return <HerdLoader />
  if (error) return <Alert color="red">{error.message}</Alert>
  const recall = data!

  return (
    <Stack>
      <PageHeader mb="xs" title={recall.recall_no}
        eyebrow={<>
          <Anchor component={Link} to="/geri-cagirma" size="sm">{t('Geri Çağırma')}</Anchor> · {t('Kök lot:')}{' '}
          <LotLink lotId={recall.root_lot_id} lotNo={recall.root_lot_no} /> — {recall.reason}
        </>}
        badges={<StatusText color={recall.status === 'open' ? 'red' : 'gray'}>{recall.status === 'open' ? t('Açık') : t('Kapalı')}</StatusText>}
        actions={<>
          <Button component="a" href={`${API_URL}/recalls/${id}/contact-list?format=csv`}
            leftSection={<IconDownload size={16} />}>
            {t('İletişim Listesi (CSV)')}
          </Button>
          <Button ref={autoNotifyBtnRef} leftSection={<IconSend size={16} />}
            onClick={() => setAutoNotifyOpen(true)}>
            {t('Otomatik İleti')}
          </Button>
          {recall.status === 'open' ? (
            <Button loading={closeRecall.isPending} onClick={() => closeRecall.mutate()}>{t('Kapat')}</Button>
          ) : (
            <Button loading={reopenRecall.isPending} onClick={() => reopenRecall.mutate()}>{t('Tekrar Aç')}</Button>
          )}
        </>} />
      {closeError && <Alert color="red" onClose={() => setCloseError(null)} withCloseButton>{closeError}</Alert>}

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Etkilenen Lotlar ({count})', { count: recall.affected_lot_count })}</Text>
        <Table striped>
          <Table.Thead>
            <Table.Tr><Table.Th>{t('Lot')}</Table.Th><Table.Th>{t('Ürün')}</Table.Th><Table.Th ta="right">{t('Derinlik')}</Table.Th><Table.Th ta="right">{t('Kalan Stok')}</Table.Th><Table.Th>{t('Durum')}</Table.Th></Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {recall.affected_lots?.map((l) => (
              <Table.Tr key={l.lot_id}>
                <Table.Td><LotLink lotId={l.lot_id} lotNo={l.lot_no} /></Table.Td>
                <Table.Td>{l.item_name}</Table.Td>
                <Table.Td ta="right">{l.depth}</Table.Td>
                <Table.Td ta="right">{qty(l.qty_on_hand, l.uom)}</Table.Td>
                <Table.Td><StatusText critical>{t('Bloke (geri çağrıldı)')}</StatusText></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Müşteri / Market Tablosu ({count} bekliyor)', { count: recall.pending_customer_count })}</Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Müşteri')}</Table.Th><Table.Th>{t('Telefon/Mail')}</Table.Th><Table.Th>{t('Lot')}</Table.Th><Table.Th>{t('İrsaliye No')}</Table.Th>
              <Table.Th ta="right">{t('Sevk')}</Table.Th><Table.Th ta="right">{t('İade')}</Table.Th><Table.Th ta="right">{t('Kalan Risk')}</Table.Th>
              <Table.Th>{t('İkinci Kademe')}</Table.Th><Table.Th>{t('Durum')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {recall.customers?.map((c) => (
              <Table.Tr key={c.id}>
                <Table.Td>
                  {c.customer_name}
                  {c.has_violation && <Badge color="red" variant="filled" ml="xs" size="xs">{t('offline ihlal')}</Badge>}
                </Table.Td>
                <Table.Td><Text size="xs">{[c.customer_phone, c.customer_email].filter(Boolean).join(' · ') || '—'}</Text></Table.Td>
                <Table.Td style={NOWRAP}><LotLink lotId={c.lot_id} lotNo={c.lot_no} /></Table.Td>
                <Table.Td style={NOWRAP}>{c.shipment_nos?.length ? c.shipment_nos.map((no) => <div key={no}>{no}</div>) : '—'}</Table.Td>
                <Table.Td ta="right">{qty(c.qty_shipped)}</Table.Td>
                <Table.Td ta="right">{qty(c.qty_returned)}</Table.Td>
                <Table.Td ta="right">{qty(c.remaining_risk_qty)}</Table.Td>
                <Table.Td>
                  <DownstreamCell known={c.downstream_known} note={c.downstream_note} entries={c.downstream ?? []}
                    onAdd={() => setDownstreamTarget({ customerId: c.customer_id, customerName: c.customer_name, lotId: c.lot_id, lotNo: c.lot_no })} />
                </Table.Td>
                <Table.Td>
                  <Select
                    size="xs"
                    w={150}
                    value={c.contact_status}
                    data={Object.entries(CONTACT_LABEL).map(([value, label]) => ({ value, label: t(label) }))}
                    onChange={(v) => v && patchCustomer.mutate({ recallCustomerId: c.id, contact_status: v })}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
            {(recall.customers?.length ?? 0) === 0 && (
              <Table.Tr><Table.Td colSpan={9}><Text c="dimmed" size="sm">{t('Bu lotlar hiçbir müşteriye sevk edilmemiş')}</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
      {downstreamTarget && (
        <DownstreamModal target={downstreamTarget} onClose={() => setDownstreamTarget(null)}
          onSaved={() => { setDownstreamTarget(null); invalidate() }} />
      )}
      <RecallAutoNotifyModal
        opened={autoNotifyOpen}
        recall={recall}
        onClose={() => setAutoNotifyOpen(false)}
        onSent={(res) => {
          setAutoNotifyOpen(false)
          setNotifyResult(res)
        }}
      />
      <RecallNotifyToast
        result={notifyResult}
        onDismiss={() => setNotifyResult(null)}
        returnFocusRef={autoNotifyBtnRef}
      />
    </Stack>
  )
}
