import { Alert, Anchor, Badge, Button, Card, Select, Stack, Text } from '@mantine/core'
import { Table } from '../components/Table'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { IconDownload } from '@tabler/icons-react'
import { Link, useParams } from 'react-router-dom'
import { DownstreamCell, DownstreamModal, type DownstreamTarget } from '../components/Downstream'
import { PageHeader } from '../components/Page'
import { LotLink } from '../components/LotLink'
import { API_URL, ApiError, apiGet, apiPatch, apiPost, type Recall } from '../lib/api'
import { qty } from '../lib/format'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'

const NOWRAP = { whiteSpace: 'nowrap' } as const

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Bilinmeyen hata'
}

const CONTACT_LABEL: Record<string, string> = { pending: 'Bekliyor', contacted: 'İletişime geçildi', confirmed: 'Onaylandı' }

export default function RecallDetail() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const [closeError, setCloseError] = useState<string | null>(null)
  const [downstreamTarget, setDownstreamTarget] = useState<DownstreamTarget | null>(null)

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
          <Anchor component={Link} to="/geri-cagirma" size="sm">Geri Çağırma</Anchor> · Kök lot:{' '}
          <LotLink lotId={recall.root_lot_id} lotNo={recall.root_lot_no} /> — {recall.reason}
        </>}
        badges={<StatusText color={recall.status === 'open' ? 'red' : 'gray'}>{recall.status === 'open' ? 'Açık' : 'Kapalı'}</StatusText>}
        actions={<>
          <Button component="a" href={`${API_URL}/recalls/${id}/contact-list?format=csv`}
            leftSection={<IconDownload size={16} />}>
            İletişim Listesi (CSV)
          </Button>
          {recall.status === 'open' ? (
            <Button loading={closeRecall.isPending} onClick={() => closeRecall.mutate()}>Kapat</Button>
          ) : (
            <Button loading={reopenRecall.isPending} onClick={() => reopenRecall.mutate()}>Tekrar Aç</Button>
          )}
        </>} />
      {closeError && <Alert color="red" onClose={() => setCloseError(null)} withCloseButton>{closeError}</Alert>}

      <Card withBorder>
        <Text fw={600} mb="sm">Etkilenen Lotlar ({recall.affected_lot_count})</Text>
        <Table striped>
          <Table.Thead>
            <Table.Tr><Table.Th>Lot</Table.Th><Table.Th>Ürün</Table.Th><Table.Th ta="right">Derinlik</Table.Th><Table.Th ta="right">Kalan Stok</Table.Th><Table.Th>Durum</Table.Th></Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {recall.affected_lots?.map((l) => (
              <Table.Tr key={l.lot_id}>
                <Table.Td><LotLink lotId={l.lot_id} lotNo={l.lot_no} /></Table.Td>
                <Table.Td>{l.item_name}</Table.Td>
                <Table.Td ta="right">{l.depth}</Table.Td>
                <Table.Td ta="right">{qty(l.qty_on_hand, l.uom)}</Table.Td>
                <Table.Td><StatusText critical>Bloke (geri çağrıldı)</StatusText></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">Müşteri / Market Tablosu ({recall.pending_customer_count} bekliyor)</Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Müşteri</Table.Th><Table.Th>Telefon/Mail</Table.Th><Table.Th>Lot</Table.Th><Table.Th>İrsaliye No</Table.Th>
              <Table.Th ta="right">Sevk</Table.Th><Table.Th ta="right">İade</Table.Th><Table.Th ta="right">Kalan Risk</Table.Th>
              <Table.Th>İkinci Kademe</Table.Th><Table.Th>Durum</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {recall.customers?.map((c) => (
              <Table.Tr key={c.id}>
                <Table.Td>
                  {c.customer_name}
                  {c.has_violation && <Badge color="red" variant="filled" ml="xs" size="xs">offline ihlal</Badge>}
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
                    data={Object.entries(CONTACT_LABEL).map(([value, label]) => ({ value, label }))}
                    onChange={(v) => v && patchCustomer.mutate({ recallCustomerId: c.id, contact_status: v })}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
            {(recall.customers?.length ?? 0) === 0 && (
              <Table.Tr><Table.Td colSpan={9}><Text c="dimmed" size="sm">Bu lotlar hiçbir müşteriye sevk edilmemiş</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
      {downstreamTarget && (
        <DownstreamModal target={downstreamTarget} onClose={() => setDownstreamTarget(null)}
          onSaved={() => { setDownstreamTarget(null); invalidate() }} />
      )}
    </Stack>
  )
}
