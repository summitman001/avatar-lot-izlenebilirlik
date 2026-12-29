import { IconArrowBackUp } from '@tabler/icons-react'
import { Alert, Anchor, Badge, Button, Card, Modal, NumberInput, Stack, Text, Textarea } from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../components/Page'
import { LotLink } from '../components/LotLink'
import { ApiError, apiGet, apiPost, type SalesOrder } from '../lib/api'
import { money, qty, unitCost } from '../lib/format'
import { StatusText } from '../components/StatusText'
import { ModalFoot, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

// Miktar 3 ondalıklı (DECIMAL(14,3)): binde birlik tamsayıda kayan nokta hatası olmadan çıkarılır.
const milli = (v: string) => Math.round(Number(v) * 1000)

const REVIEW_BADGE = {
  open: { color: 'gold', label: 'İncelemede' },
  reviewed: { color: 'brand', label: 'İncelendi' },
  returned: { color: 'gray', label: 'İade edildi' },
} as const

export default function SalesOrderDetail() {
  const { t, locale } = useI18n()
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const orderQuery = useQuery({
    queryKey: ['sales-order', id],
    queryFn: () => apiGet<SalesOrder>(`/sales-orders/${id}`),
  })
  const [returnOpened, { open: openReturn, close: closeReturn }] = useDisclosure(false)
  const [returnLine, setReturnLine] = useState<{ id: string; label: string; customerId: string } | null>(null)

  if (orderQuery.isLoading) return <HerdLoader />
  if (orderQuery.error) return <Alert color="red">{orderQuery.error.message}</Alert>
  const order = orderQuery.data!
  const recallViolation = order.lines?.some((l) => l.recall_violation)
  const negativeStock = order.lines?.some((l) => l.negative_stock_violation)

  return (
    <Stack>
      <PageHeader mb="xs" title={order.order_no}
        eyebrow={<><Anchor component={Link} to="/satis-sevkiyat" size="sm">{t('Satış / Sevkiyat')}</Anchor> · {order.customer_name} — {new Date(order.sold_at).toLocaleString(locale)}</>}
        badges={<>
          {recallViolation && <Badge color="red" variant="filled">{t('Geri çağırma ihlali')}</Badge>}
          {negativeStock && <Badge color="red" variant="filled">{t('Eksi stok (çevrimdışı)')}</Badge>}
          {order.review_status && (
            <StatusText color={REVIEW_BADGE[order.review_status].color}>{t(REVIEW_BADGE[order.review_status].label)}</StatusText>
          )}
        </>} />

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Satış Satırları')}</Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Lot')}</Table.Th><Table.Th>{t('Ürün')}</Table.Th>
              <Table.Th ta="right">{t('Miktar')}</Table.Th><Table.Th ta="right">{t('Birim Fiyat')}</Table.Th>
              <Table.Th ta="right">{t('Tutar')}</Table.Th><Table.Th>{t('Stok Hareketi')}</Table.Th><Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {order.lines?.map((l) => {
              const left = milli(l.qty) - milli(l.returned_qty) // iade edilebilir, binde bir
              return (
                <Table.Tr key={l.id}>
                  <Table.Td>
                    <LotLink lotId={l.lot_id} lotNo={l.lot_no} />
                    {l.recall_violation && <Badge color="red" variant="filled" ml="xs">{t('Bloke lot satışı')}</Badge>}
                    {l.negative_stock_violation && <Badge color="red" variant="filled" ml="xs">{t('Stok yetersizken satıldı')}</Badge>}
                    {milli(l.returned_qty) > 0 && <Text span size="xs" c="dimmed" ml="xs">{t('İade: {qty}', { qty: qty(l.returned_qty) })}</Text>}
                  </Table.Td>
                  <Table.Td>{l.item_name}</Table.Td>
                  <Table.Td ta="right">{qty(l.qty)}</Table.Td>
                  <Table.Td ta="right">{unitCost(l.unit_price)}</Table.Td>
                  <Table.Td ta="right">{money(l.line_total)}</Table.Td>
                  <Table.Td><Text size="xs" c="dimmed">{l.stock_movement_id ?? '—'}</Text></Table.Td>
                  <Table.Td>
                    {left > 0 && (
                      <Button size="compact-sm" variant="subtle" leftSection={<IconArrowBackUp size={14} />} onClick={() => { setReturnLine({ id: l.id, label: t('{lotNo} (satılan {sold}, iade edilebilir {left})', { lotNo: l.lot_no, sold: qty(l.qty), left: qty((left / 1000).toFixed(3)) }), customerId: order.customer_id }); openReturn() }}>
                        {t('İade Al')}
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              )
            })}
            <Table.Tr>
              <Table.Td colSpan={4} fw={700}>{t('Toplam')}</Table.Td>
              <Table.Td ta="right" fw={700}>{money(order.total_amount)}</Table.Td>
              <Table.Td /><Table.Td />
            </Table.Tr>
          </Table.Tbody>
        </Table>
      </Card>

      {order.shipments && order.shipments.length > 0 && (
        <Card withBorder>
          <Text fw={600} mb="sm">{t('Sevkiyatlar')}</Text>
          <Table>
            <Table.Thead>
              <Table.Tr><Table.Th>{t('Sevkiyat No')}</Table.Th><Table.Th>{t('Tarih')}</Table.Th><Table.Th>{t('Lot / Miktar')}</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {order.shipments.map((sh) => (
                <Table.Tr key={sh.id}>
                  <Table.Td>{sh.shipment_no}</Table.Td>
                  <Table.Td>{new Date(sh.shipped_at).toLocaleString(locale)}</Table.Td>
                  <Table.Td>
                    {sh.lines?.map((l) => (
                      <Text key={l.id} size="sm"><LotLink lotId={l.lot_id} lotNo={l.lot_no} />: {qty(l.qty)}</Text>
                    ))}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}

      <ReturnModal
        opened={returnOpened}
        onClose={closeReturn}
        salesLine={returnLine}
        onDone={() => qc.invalidateQueries({ queryKey: ['sales-order', id] })}
      />
    </Stack>
  )
}

function ReturnModal({ opened, onClose, salesLine, onDone }: {
  opened: boolean
  onClose: () => void
  salesLine: { id: string; label: string; customerId: string } | null
  onDone: () => void
}) {
  const { t } = useI18n()
  const [qty, setQty] = useState<number | ''>('')
  const [reason, setReason] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const create = useMutation({
    mutationFn: () => {
      if (!salesLine) throw new Error('satis satiri secilmedi')
      return apiPost(`/customer-returns`, {
        customer_id: salesLine.customerId,
        sales_line_id: salesLine.id,
        qty: String(qty),
        reason,
      })
    },
    onSuccess: () => {
      setQty('')
      setReason('')
      onDone()
      onClose()
    },
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Modal opened={opened} onClose={onClose} title={t('Müşteri İadesi')} size={640}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        <Text size="xs" c="dimmed">{t('Satış satırı: {label}', { label: salesLine?.label ?? '' })}</Text>
        <NumberInput {...required(t('İade miktarı'), Number(qty) > 0)} min={0} decimalScale={3} hideControls value={qty} onChange={(v) => setQty(v as number)} />
        <Textarea {...required(t('Sebep'), !!reason)} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" loading={create.isPending} disabled={!(Number(qty) > 0) || !reason} onClick={() => create.mutate()}>{t('İadeyi Kaydet')}</Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
