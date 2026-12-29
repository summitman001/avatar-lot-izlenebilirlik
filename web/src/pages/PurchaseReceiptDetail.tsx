import { Alert, Anchor, Badge, Card, SimpleGrid, Stack, Text } from '@mantine/core'
import { Table } from '../components/Table'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../components/Page'
import { LotLink } from '../components/LotLink'
import { LotReason, LotStatusBadge } from '../components/LotStatus'
import { ApiError, apiGet, type PurchaseReceiptDetail } from '../lib/api'
import { money, qty, unitCost } from '../lib/format'
import { t as tr, useI18n } from '../lib/i18n'
import HerdLoader from '../components/HerdLoader'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : tr('Bilinmeyen hata')
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  const { t } = useI18n()
  return (
    <div>
      <Text size="xs" c="dimmed">{t(label)}</Text>
      <Text fw={600}>{value}</Text>
    </div>
  )
}

export default function PurchaseReceiptDetailPage() {
  const { t, locale } = useI18n()
  const { id = '' } = useParams()
  const { data, isLoading, error } = useQuery({
    queryKey: ['purchase-receipt', id],
    queryFn: () => apiGet<PurchaseReceiptDetail>(`/purchase-receipts/${id}`),
  })

  if (isLoading) return <HerdLoader />
  if (error) return <Alert color="red">{err(error)}</Alert>
  const r = data!

  return (
    <Stack>
      <PageHeader mb="xs" title={r.doc_no}
        eyebrow={<><Anchor component={Link} to="/alislar" size="sm">{t('Alışlar')}</Anchor> · {r.supplier_name} — {r.received_at}</>}
        badges={r.has_mismatch && <Badge color="red" variant="filled">{t('Tutar uyuşmazlığı')}</Badge>} />

      <Card withBorder>
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <Stat label="Tedarikçi" value={r.supplier_name} />
          <Stat label="Fatura No" value={r.invoice_no ?? '—'} />
          <Stat label="Tarih" value={r.received_at} />
          <Stat label="Toplam Tutar" value={money(r.total_amount)} />
        </SimpleGrid>
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Satırlar')}</Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Ürün</Table.Th>
              <Table.Th>Lot</Table.Th>
              <Table.Th ta="right">Miktar</Table.Th>
              <Table.Th ta="right">Birim Fiyat</Table.Th>
              <Table.Th ta="right">Hesaplanan Tutar</Table.Th>
              <Table.Th ta="right">Beyan Edilen Tutar</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {r.lines.map((l) => (
              <Table.Tr key={l.id} bg={l.has_mismatch ? 'var(--mantine-color-red-light)' : undefined}>
                <Table.Td>{l.item_name} <Text span size="xs" c="dimmed">({l.item_code})</Text></Table.Td>
                <Table.Td><LotLink lotId={l.lot_id} lotNo={l.lot_no} /></Table.Td>
                <Table.Td ta="right">{qty(l.qty, r.lots.find((x) => x.id === l.lot_id)?.uom)}</Table.Td>
                <Table.Td ta="right">{unitCost(l.unit_price)}</Table.Td>
                <Table.Td ta="right" fw={l.has_mismatch ? 700 : undefined}>{money(l.line_total)}</Table.Td>
                <Table.Td ta="right" c={l.has_mismatch ? 'red' : undefined} fw={l.has_mismatch ? 700 : undefined}>
                  {money(l.declared_line_total)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {r.has_mismatch && (
          <Alert color="red" mt="sm">
            {t('Kırmızı işaretli satırlarda hesaplanan tutar (miktar × birim fiyat) belgede beyan edilen tutardan farklı. Hangisinin doğru olduğu ayrıca araştırılmalıdır (bkz. docs/assumptions.md).')}
          </Alert>
        )}
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Oluşan Lotlar')}</Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Lot</Table.Th>
              <Table.Th>Ürün</Table.Th>
              <Table.Th ta="right">İlk Miktar</Table.Th>
              <Table.Th ta="right">Eldeki Miktar</Table.Th>
              <Table.Th>Durum</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {r.lots.map((lot) => (
              <Table.Tr key={lot.id}>
                <Table.Td><LotLink lotId={lot.id} lotNo={lot.lot_no} /></Table.Td>
                <Table.Td>{lot.item_name}</Table.Td>
                <Table.Td ta="right">{qty(lot.initial_qty, lot.uom)}</Table.Td>
                <Table.Td ta="right">{qty(lot.qty_on_hand, lot.uom)}</Table.Td>
                <Table.Td>
                  <LotStatusBadge status={lot.status} />
                  {lot.blocked_reason && <LotReason reason={lot.blocked_reason} />}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Stok Hareketleri')}</Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Lot</Table.Th>
              <Table.Th ta="right">Miktar</Table.Th>
              <Table.Th ta="right">Birim Maliyet</Table.Th>
              <Table.Th>Tarih</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {r.movements.map((m) => (
              <Table.Tr key={m.id}>
                <Table.Td><LotLink lotId={m.lot_id} lotNo={m.lot_no} /></Table.Td>
                <Table.Td ta="right">{qty(m.qty)}</Table.Td>
                <Table.Td ta="right">{unitCost(m.unit_cost)}</Table.Td>
                <Table.Td>{new Date(m.created_at).toLocaleString(locale)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
    </Stack>
  )
}
