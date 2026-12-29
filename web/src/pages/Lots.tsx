import { Alert, Badge, Button, Group, Modal, NumberInput, Select, Stack, Text, Textarea, TextInput, Tooltip, UnstyledButton } from '@mantine/core'
import { Table } from '../components/Table'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { IconAlertTriangle, IconArrowsRightLeft, IconHistory, IconLock, IconLockOpen, IconSearch, IconTrash } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FilterChips, PageHeader, SUMMARY_LIMIT, countBy } from '../components/Page'
import { LotLink } from '../components/LotLink'
import { LOT_STATUS as STATUS, LotReason, LotStatusBadge } from '../components/LotStatus'
import { ApiError, apiGet, apiPost, type List, type Lot, type StockMovement, type StockTransfer, type Warehouse } from '../lib/api'
import { money, qty as fmtQty, unitCost } from '../lib/format'
import { t as tr, useI18n } from '../lib/i18n'
import { uuidv7 } from '../lib/uuid7'
import { FieldRow, ModalFoot, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : tr('Bilinmeyen hata')
}

// Alış belgesinde hesaplanan tutar ile beyan edilen tutar farklıysa (has_mismatch) uyarı rozeti.
function MismatchBadge({ lot }: { lot: Lot }) {
  const { t } = useI18n()
  const p = lot.purchase
  if (!p?.has_mismatch) return null
  return (
    <Tooltip label={t('Belge {docNo}: hesaplanan {calc} ≠ beyan edilen {declared}', { docNo: p.doc_no, calc: money(p.line_total), declared: money(p.declared_line_total) })}>
      <Badge color="red" variant="filled" display="block" mt={4}>
        {t('Tutar uyuşmazlığı')}
      </Badge>
    </Tooltip>
  )
}

export default function Lots() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const qc = useQueryClient()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [status, setStatus] = useState<string | null>(params.get('status'))
  const [onlyMismatch, setOnlyMismatch] = useState(false)
  const [debouncedQ] = useDebouncedValue(q, 300)
  const [blockTarget, setBlockTarget] = useState<Lot | null>(null)
  const [blockReason, setBlockReason] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [opened, { open, close }] = useDisclosure(false)
  const [transferTarget, setTransferTarget] = useState<Lot | null>(null)
  const [wasteTarget, setWasteTarget] = useState<Lot | null>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['lots', debouncedQ, status, onlyMismatch],
    queryFn: () =>
      apiGet<List<Lot>>('/lots', {
        q: debouncedQ,
        status: status ?? undefined,
        has_mismatch: onlyMismatch ? 'true' : undefined,
      }),
  })

  const all = useQuery({
    queryKey: ['lots', 'summary'],
    queryFn: () => apiGet<List<Lot>>('/lots', { limit: String(SUMMARY_LIMIT) }),
  })
  const lots = all.data?.items
  const byStatus = countBy(lots, (l) => l.status)
  const mismatchCount = lots?.filter((l) => l.purchase?.has_mismatch).length

  const invalidate = () => qc.invalidateQueries({ queryKey: ['lots'] })

  const block = useMutation({
    mutationFn: (lot: Lot) => apiPost(`/lots/${lot.id}/block`, { reason: blockReason }),
    onSuccess: () => { invalidate(); close(); setBlockReason('') },
    onError: (e) => setActionError(err(e)),
  })
  const unblock = useMutation({
    mutationFn: (lot: Lot) => apiPost(`/lots/${lot.id}/unblock`),
    onSuccess: invalidate,
    onError: (e) => setActionError(err(e)),
  })

  return (
    <>
      <PageHeader eyebrow="Her lotun kaynağı, eldeki miktarı ve durumu" title="Lotlar" />
      <Group justify="space-between" mb="md">
        <FilterChips value={status} onChange={setStatus} allCount={lots?.length}
          options={(Object.keys(STATUS) as Lot['status'][]).map((s) => (
            { value: s, label: STATUS[s].label, count: byStatus[s] ?? 0, color: STATUS[s].color }))} />
        <Group gap="xs">
          <UnstyledButton className="filter-chip" data-active={onlyMismatch || undefined} aria-pressed={onlyMismatch}
            onClick={() => setOnlyMismatch((v) => !v)}>
            <IconAlertTriangle size={14} color="var(--mantine-color-red-filled)" />
            {t('Tutar uyuşmazlığı')}
            {mismatchCount != null && <span className="chip-count">{mismatchCount}</span>}
          </UnstyledButton>
          <TextInput radius="xl" w={240} leftSection={<IconSearch size={16} />} placeholder={t('Lot no veya ürün ara')}
            value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        </Group>
      </Group>
      {error && <Alert color="red">{error.message}</Alert>}
      {actionError && <Alert color="red" mb="sm" onClose={() => setActionError(null)} withCloseButton>{actionError}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        // Dar ekranda tablo kart içinde yana kayar; eylemler alt alta bölünmez.
        <Table.ScrollContainer minWidth={960} type="native">
          <Table striped highlightOnHover withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Lot no</Table.Th>
                <Table.Th>Ürün</Table.Th>
                <Table.Th>Tedarikçi</Table.Th>
                <Table.Th ta="right">Eldeki miktar</Table.Th>
                <Table.Th ta="right">Birim maliyet</Table.Th>
                <Table.Th>Durum</Table.Th>
                <Table.Th></Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.items.map((lot) => (
                <Table.Tr key={lot.id}>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    <LotLink lotId={lot.id} lotNo={lot.lot_no} />
                    {lot.root_lot_id && lot.root_lot_no && lot.root_lot_id !== lot.id && (
                      <Text size="xs" c="dimmed" mt={2}>
                        {t('Kök:')} <LotLink lotId={lot.root_lot_id} lotNo={lot.root_lot_no} />
                      </Text>
                    )}
                    <Text size="xs" c="dimmed" mt={2}>{t('Giriş {date}', { date: lot.received_or_produced_at })}</Text>
                    <MismatchBadge lot={lot} />
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" style={{ whiteSpace: 'nowrap' }}>{lot.item_name}</Text>
                    <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{lot.item_code}</Text>
                  </Table.Td>
                  <Table.Td>{lot.supplier_name ?? '—'}</Table.Td>
                  {/* Miktar ve maliyet string olarak biçimlenir; Number'a çevrilmez (lib/format). */}
                  <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                    <Text size="sm">{fmtQty(lot.qty_on_hand, lot.uom)}</Text>
                    <Text size="xs" c="dimmed">{t('ilk {qty}', { qty: fmtQty(lot.initial_qty, lot.uom) })}</Text>
                  </Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{unitCost(lot.unit_cost)}</Table.Td>
                  <Table.Td miw={lot.blocked_reason ? 240 : 110}>
                    <LotStatusBadge status={lot.status} />
                    {lot.blocked_reason && <LotReason reason={lot.blocked_reason} />}
                  </Table.Td>
                  <Table.Td>
                    <Group gap={2} wrap="nowrap" justify="flex-end">
                      {lot.status === 'blocked' ? (
                        <Button size="compact-sm" variant="subtle" color="brand" leftSection={<IconLockOpen size={14} />} loading={unblock.isPending} onClick={() => unblock.mutate(lot)}>
                          {t('Aç')}
                        </Button>
                      ) : lot.status === 'active' ? (
                        <Button size="compact-sm" variant="subtle" color="gold" leftSection={<IconLock size={14} />} onClick={() => { setBlockTarget(lot); open() }}>
                          {t('Blokla')}
                        </Button>
                      ) : null}
                      {lot.status !== 'consumed' && Number(lot.qty_on_hand ?? '0') > 0 && (
                        <>
                          <Button size="compact-sm" variant="subtle" leftSection={<IconArrowsRightLeft size={14} />} onClick={() => setTransferTarget(lot)}>
                            {t('Transfer')}
                          </Button>
                          <Button size="compact-sm" variant="subtle" color="red" leftSection={<IconTrash size={14} />} onClick={() => setWasteTarget(lot)}>
                            {t('Fire')}
                          </Button>
                        </>
                      )}
                      <Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconHistory size={14} />} component={Link} to={`/stok-hareketleri?lot_id=${lot.id}`}>
                        {t('Hareketler')}
                      </Button>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {transferTarget && <TransferModal lot={transferTarget} onClose={() => setTransferTarget(null)} />}
      {wasteTarget && <WasteModal lot={wasteTarget} onClose={() => setWasteTarget(null)} />}
      <Modal opened={opened} onClose={close} title={t('Lotu Blokla: {lotNo}', { lotNo: blockTarget?.lot_no ?? '' })} size={640}>
        <Stack gap="sm">
          <Textarea {...required('Sebep', !!blockReason)} value={blockReason} onChange={(e) => setBlockReason(e.currentTarget.value)} />
          <ModalFoot>
            <Button onClick={close}>{t('Vazgeç')}</Button>
            <Button variant="filled" color="gold" loading={block.isPending} disabled={!blockReason}
              onClick={() => blockTarget && block.mutate(blockTarget)}>
              {t('Blokla')}
            </Button>
          </ModalFoot>
        </Stack>
      </Modal>
    </>
  )
}

// Dış üretici deposundaki stok üretim emrine aittir (yalnızca sevk/teslim/iade): transfer/fire kaynağı
// olamaz, sunucu da reddeder. Depolar yüklenmeden liste boş kalır.
function ownBalances(lot: Lot | undefined, warehouses: Warehouse[] | undefined) {
  if (!warehouses) return []
  const external = new Set(warehouses.filter((w) => w.warehouse_type === 'external_producer').map((w) => w.id))
  return (lot?.balances ?? []).filter((b) => Number(b.qty_on_hand) > 0 && !external.has(b.warehouse_id))
}

// Depolar arasi transfer: kaynak depo lotun bakiyeli depolarindan secilir. Bloke/geri cagrilmis lot
// yalnizca karantina deposuna tasinabilir (sunucu da zorlar).
function TransferModal({ lot, onClose }: { lot: Lot; onClose: () => void }) {
  const { t, locale } = useI18n()
  const qc = useQueryClient()
  const detail = useQuery({ queryKey: ['lot', lot.id], queryFn: () => apiGet<Lot>(`/lots/${lot.id}`) })
  const warehouses = useQuery({ queryKey: ['warehouses'], queryFn: () => apiGet<List<Warehouse>>('/warehouses') })
  const [fromId, setFromId] = useState<string | null>(null)
  const [toId, setToId] = useState<string | null>(null)
  const [qty, setQty] = useState<number | ''>('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [transferId] = useState(uuidv7) // idempotency anahtari

  const sources = ownBalances(detail.data, warehouses.data?.items)
  const source = sources.find((b) => b.warehouse_id === fromId)
  const targets = (warehouses.data?.items ?? [])
    .filter((w) => w.id !== fromId && w.warehouse_type !== 'external_producer')
    .filter((w) => lot.status === 'active' || w.warehouse_type === 'quarantine')

  const create = useMutation({
    mutationFn: () => apiPost<StockTransfer>('/stock-transfers', {
      id: transferId, from_warehouse_id: fromId, to_warehouse_id: toId, note: note || undefined,
      lines: [{ lot_id: lot.id, qty: String(qty) }],
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['lots'] }); onClose() },
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Modal opened onClose={onClose} title={t('Depo Transferi: {lotNo}', { lotNo: lot.lot_no })} size={640}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        {lot.status !== 'active' && (
          <Alert color="gold">{t('Lot {status}: yalnızca karantina deposuna taşınabilir.', { status: t(STATUS[lot.status].label).toLocaleLowerCase(locale) })}</Alert>
        )}
        <FieldRow>
          <Select {...required('Kaynak depo', !!fromId)} value={fromId} onChange={setFromId}
            data={sources.map((b) => ({ value: b.warehouse_id, label: `${b.warehouse_code} (${fmtQty(b.qty_on_hand, lot.uom)})` }))} />
          <Select {...required('Hedef depo', !!toId)} value={toId} onChange={setToId}
            data={targets.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` }))} />
          <NumberInput {...required(source ? t('Miktar (en fazla {max})', { max: fmtQty(source.qty_on_hand, lot.uom) }) : t('Miktar ({uom})', { uom: lot.uom }), qty !== '' && qty > 0)}
            min={0} decimalScale={3} hideControls value={qty} onChange={(v) => setQty(typeof v === 'number' ? v : '')} />
          <TextInput label={t('Not (isteğe bağlı)')} maxLength={400} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        </FieldRow>
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" loading={create.isPending} disabled={!fromId || !toId || qty === '' || qty <= 0}
            onClick={() => create.mutate()}>
            {t('Transfer et')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}

// Fire kaydı (Görev 3: "fire hareketleri lot bazında kaydedilir"): seçilen depodaki miktar waste_out
// hareketiyle düşülür. Geri çağrılmış/bloke lotun imhası da buradan kaydedilir.
function WasteModal({ lot, onClose }: { lot: Lot; onClose: () => void }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const detail = useQuery({ queryKey: ['lot', lot.id], queryFn: () => apiGet<Lot>(`/lots/${lot.id}`) })
  const warehouses = useQuery({ queryKey: ['warehouses'], queryFn: () => apiGet<List<Warehouse>>('/warehouses') })
  const [warehouseId, setWarehouseId] = useState<string | null>(null)
  const [qty, setQty] = useState<number | ''>('')
  const [reason, setReason] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [movementId] = useState(uuidv7) // idempotency anahtarı

  const sources = ownBalances(detail.data, warehouses.data?.items)
  const source = sources.find((b) => b.warehouse_id === warehouseId)
  const save = useMutation({
    mutationFn: () => apiPost<StockMovement>(`/lots/${lot.id}/waste`, {
      id: movementId, warehouse_id: warehouseId, qty: String(qty), reason,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['lots'] }); onClose() },
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Modal opened onClose={onClose} title={t('Fire Kaydı: {lotNo}', { lotNo: lot.lot_no })} size={640}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        <FieldRow>
          <Select {...required('Depo', !!warehouseId)} value={warehouseId} onChange={setWarehouseId}
            data={sources.map((b) => ({ value: b.warehouse_id, label: `${b.warehouse_code} (${fmtQty(b.qty_on_hand, lot.uom)})` }))} />
          <NumberInput {...required(source ? t('Fire miktarı (en fazla {max})', { max: fmtQty(source.qty_on_hand, lot.uom) }) : t('Fire miktarı ({uom})', { uom: lot.uom }), qty !== '' && qty > 0)}
            min={0} decimalScale={3} hideControls value={qty} onChange={(v) => setQty(typeof v === 'number' ? v : '')} />
        </FieldRow>
        <TextInput {...required('Sebep', !!reason.trim())} maxLength={400} placeholder={t('bozulma, imha, …')} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" color="red" loading={save.isPending} disabled={!warehouseId || qty === '' || qty <= 0 || !reason.trim()}
            onClick={() => save.mutate()}>
            {t('Fire kaydet')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
