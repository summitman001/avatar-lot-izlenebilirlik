import { Alert, Button, Group, Modal, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FilterChips, PageHeader, SUMMARY_LIMIT, countBy } from '../components/Page'
import { ApiError, apiGet, apiPost, type Item, type List, type ProductionOrder, type Supplier, type Warehouse } from '../lib/api'
import { qty, unitCost } from '../lib/format'
import { warningLabel } from '../lib/messages'
import { StatusText } from '../components/StatusText'
import { FieldRow, ModalFoot, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { useI18n } from '../lib/i18n'

export const STATUS: Record<ProductionOrder['status'], { label: string; color: string }> = {
  draft: { label: 'Taslak', color: 'gray' },
  materials_sent: { label: 'Sevk Edildi', color: 'gold' },
  received: { label: 'Teslim Alındı', color: 'brand' },
  closed: { label: 'Kapandı', color: 'brand' },
}

export default function ProductionOrders() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { data, isLoading, error } = useQuery({
    queryKey: ['production-orders'],
    queryFn: () => apiGet<List<ProductionOrder>>('/production-orders', { limit: String(SUMMARY_LIMIT) }),
    refetchInterval: 10_000,
  })
  const [opened, { open, close }] = useDisclosure(false)
  const [status, setStatus] = useState<string | null>(null)
  const byStatus = countBy(data?.items, (o) => o.status)
  const rows = data?.items.filter((o) => !status || o.status === status) ?? []

  return (
    <>
      <PageHeader eyebrow="Hammaddeyi dış üreticiye gönder, mamulü teslim al, maliyeti kapat" title="Dış Üretim"
        actions={<Button leftSection={<IconPlus size={16} />} onClick={open}>{t('Yeni Sipariş')}</Button>} />
      <Group mb="md">
        <FilterChips value={status} onChange={setStatus} allCount={data?.items.length}
          options={(Object.keys(STATUS) as ProductionOrder['status'][]).map((s) => (
            { value: s, label: STATUS[s].label, count: byStatus[s] ?? 0, color: STATUS[s].color }))} />
      </Group>
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Sipariş No</Table.Th>
              <Table.Th>Ürün</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th ta="right">Planlanan</Table.Th>
              <Table.Th ta="right">Teslim Alınan</Table.Th>
              <Table.Th ta="right">EKP</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((o) => (
              <Table.Tr key={o.id} onClick={() => navigate(`/dis-uretim/${o.id}`)} style={{ cursor: 'pointer' }}>
                <Table.Td>{o.order_no}</Table.Td>
                <Table.Td>{o.product_item_name}</Table.Td>
                <Table.Td>
                  <StatusText color={STATUS[o.status].color}>{STATUS[o.status].label}</StatusText>
                  {o.warnings.length > 0 && (
                    <div><StatusText color="gold" size="xs">{o.warnings.map(warningLabel).join(', ')}</StatusText></div>
                  )}
                </Table.Td>
                <Table.Td ta="right">{qty(o.planned_qty, t('adet'))}</Table.Td>
                <Table.Td ta="right">{qty(o.received_qty, t('adet'))}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{unitCost(o.ekp_unit)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <NewOrderModal opened={opened} onClose={close} />
    </>
  )
}

function NewOrderModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [productItemId, setProductItemId] = useState<string | null>(null)
  const [producerSupplierId, setProducerSupplierId] = useState<string | null>(null)
  const [externalWarehouseId, setExternalWarehouseId] = useState<string | null>(null)
  const [orderNo, setOrderNo] = useState('')
  const [plannedQty, setPlannedQty] = useState<number | ''>('')
  const [serviceUnitPrice, setServiceUnitPrice] = useState<number | ''>(0)
  const [salePrice, setSalePrice] = useState<number | ''>('')
  const [formError, setFormError] = useState<string | null>(null)

  const products = useQuery({
    queryKey: ['items', 'finished'],
    queryFn: () => apiGet<List<Item>>('/items', { item_type: 'finished', is_active: 'true' }),
  })
  const producers = useQuery({
    queryKey: ['suppliers', 'external_producer'],
    queryFn: () => apiGet<List<Supplier>>('/suppliers', { supplier_type: 'external_producer' }),
  })
  const warehouses = useQuery({
    queryKey: ['warehouses', 'external_producer'],
    queryFn: () => apiGet<List<Warehouse>>('/warehouses', { warehouse_type: 'external_producer' }),
  })

  const create = useMutation({
    mutationFn: () =>
      apiPost<ProductionOrder>('/production-orders', {
        order_no: orderNo || undefined,
        product_item_id: productItemId,
        producer_supplier_id: producerSupplierId,
        external_warehouse_id: externalWarehouseId,
        planned_qty: String(plannedQty),
        service_unit_price: String(serviceUnitPrice),
        sale_price: salePrice === '' ? undefined : String(salePrice),
      }),
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: ['production-orders'] })
      onClose()
      navigate(`/dis-uretim/${order.id}`)
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : t('Bilinmeyen hata')),
  })

  return (
    <Modal opened={opened} onClose={onClose} title={t('Yeni Dış Üretim Siparişi')} size={960}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        <div className="modal-grid">
          <div className="modal-col">
            <FieldRow>
              <Select
                {...required('Mamul', !!productItemId)}
                placeholder={t('Ürün seçin')}
                data={products.data?.items.map((i) => ({ value: i.id, label: `${i.name} (${i.code})` })) ?? []}
                value={productItemId}
                onChange={setProductItemId}
              />
              <NumberInput {...required('Planlanan adet', Number(plannedQty) > 0)} min={0} decimalScale={3} hideControls value={plannedQty} onChange={(v) => setPlannedQty(v as number)} />
              <Select
                {...required('Dış üretici', !!producerSupplierId)}
                placeholder={t('Tedarikçi seçin')}
                data={producers.data?.items.map((s) => ({ value: s.id, label: s.name })) ?? []}
                value={producerSupplierId}
                onChange={setProducerSupplierId}
              />
              <Select
                {...required('Dış üretici deposu', !!externalWarehouseId)}
                placeholder={t('Depo seçin')}
                data={warehouses.data?.items.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })) ?? []}
                value={externalWarehouseId}
                onChange={setExternalWarehouseId}
              />
            </FieldRow>
            <NumberInput {...required('Hizmet birim fiyatı (€/adet, kalemli üretici giderinde 0)', serviceUnitPrice !== '')}
              min={0} decimalScale={4} hideControls value={serviceUnitPrice} onChange={(v) => setServiceUnitPrice(v as number)} />
          </div>
          <div className="modal-col modal-side">
            <Text size="xs" fw={600} tt="uppercase" c="dimmed">{t('İsteğe bağlı')}</Text>
            <TextInput label={t('Sipariş No')} placeholder={t('Boşsa otomatik (URT-YYYY-NNN)')} value={orderNo} onChange={(e) => setOrderNo(e.currentTarget.value)} />
            <NumberInput label={t('Satış fiyatı / VKP (€/adet)')} min={0} decimalScale={4} hideControls value={salePrice} onChange={(v) => setSalePrice(v as number)} />
          </div>
        </div>
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled"
            loading={create.isPending}
            disabled={!productItemId || !producerSupplierId || !externalWarehouseId || !(Number(plannedQty) > 0) || serviceUnitPrice === ''}
            onClick={() => create.mutate()}
          >
            {t('Oluştur')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
