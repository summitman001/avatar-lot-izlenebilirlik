import {
  ActionIcon, Alert, Anchor, Badge, Button, Card, Grid, Group, Image, Modal, NumberInput,
  Select, Stack, Text, TextInput, Tooltip,
} from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus, IconTrash, IconX } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { NewItemModal } from '../components/NewItemModal'
import { PageHeader } from '../components/Page'
import { ocrWarning } from '../lib/messages'
import { StatusText } from '../components/StatusText'
import {
  ApiError, OCR_CONFIDENCE_HIGH, OCR_CONFIDENCE_MEDIUM, apiDelete, apiFileURL, apiGet, apiPost,
  type CreatePurchaseReceiptRequest, type Item, type InvoiceImportDetail as InvoiceImportDetailT,
  type List, type MatchCandidate, type OcrField, type Supplier, type Warehouse,
} from '../lib/api'
import { FieldRow, ModalFoot, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

function confidenceColor(c: number): string {
  if (c >= OCR_CONFIDENCE_HIGH) return 'brand'
  if (c >= OCR_CONFIDENCE_MEDIUM) return 'gold'
  return 'red'
}

// ConfidenceBadge: her alanin yaninda "oneri" etiketi + guven gostergesi (yuksek/orta/dusuk renk
// kodu, bkz. docs/invoice-ocr.md). Hicbir alan "dogru" diye sunulmaz.
function ConfidenceBadge({ field }: { field: OcrField }) {
  const { t } = useI18n()
  return (
    <Tooltip label={field.source_text ? t('Okunan: "{text}"', { text: field.source_text }) : t('Okunamadı')} multiline w={260}>
      <StatusText size="xs" color={confidenceColor(field.confidence)}>
        {t('öneri %{pct}', { pct: Math.round(field.confidence * 100) })}
      </StatusText>
    </Tooltip>
  )
}

// lowConfidenceStyle: dusuk guvenli alanlar sari cerceveli, kullanicinin dikkatini ceker.
function lowConfidenceStyle(field: OcrField | undefined): React.CSSProperties | undefined {
  if (!field || field.confidence >= OCR_CONFIDENCE_MEDIUM) return undefined
  return { borderColor: 'var(--mantine-color-gold-6)', borderWidth: 2 }
}

interface LineForm {
  key: number
  lotNo: string
  itemId: string | null
  warehouseId: string | null
  qty: string
  unitPrice: string
  declaredLineTotal: string
  expiryDate: string
  ocrQty?: OcrField
  ocrPrice?: OcrField
  ocrTotal?: OcrField
  ocrLot?: OcrField
  ocrName?: OcrField
  candidates: MatchCandidate[]
  warnings: string[]
}

let nextKey = 1

// Kesin eşleşme (skor 1) formda seçili gelir; diğerlerinde kullanıcı adaylardan seçer.
const certainId = (c?: MatchCandidate[]) => (c?.[0]?.score === 1 ? c[0].id : null)

export default function InvoiceImportDetailPage() {
  const { t } = useI18n()
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const { data, isLoading, error } = useQuery({
    queryKey: ['invoice-import', id],
    queryFn: () => apiGet<InvoiceImportDetailT>(`/invoice-imports/${id}`),
  })

  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => apiGet<List<Supplier>>('/suppliers') })
  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => apiGet<List<Item>>('/items', { is_active: 'true' }) })
  const warehouses = useQuery({ queryKey: ['warehouses'], queryFn: () => apiGet<List<Warehouse>>('/warehouses') })

  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [invoiceNo, setInvoiceNo] = useState('')
  const [receivedAt, setReceivedAt] = useState('')
  const [lines, setLines] = useState<LineForm[]>([])
  const [formError, setFormError] = useState<string | null>(null)
  const [rawOpened, { toggle: toggleRaw }] = useDisclosure(false)
  const [newSupplierOpened, { open: openNewSupplier, close: closeNewSupplier }] = useDisclosure(false)
  const [newItemForLine, setNewItemForLine] = useState<number | null>(null)

  // OCR onerisi yuklenince formu BASLANGIC degeri olarak doldurur; kullanici sonra her alani
  // duzeltebilir. hicbir alan otomatik "onaylanmis" sayilmaz.
  useEffect(() => {
    if (!data) return
    const open = data.status === 'extracted'
    setSupplierId(open ? certainId(data.supplier_candidates) : null)
    setInvoiceNo(data.ocr.document_no.value ?? '')
    setReceivedAt(data.ocr.document_date.value ?? new Date().toISOString().slice(0, 10))
    setLines(
      data.ocr.lines.map((l, i) => ({
        key: nextKey++,
        lotNo: l.lot_no.value ?? '',
        itemId: open ? certainId(data.line_item_candidates[i]) : null,
        warehouseId: null,
        qty: l.quantity.value ?? '',
        unitPrice: l.unit_price.value ?? '',
        declaredLineTotal: l.line_total.value ?? '',
        expiryDate: l.expiry_date.value ?? '',
        ocrQty: l.quantity, ocrPrice: l.unit_price, ocrTotal: l.line_total, ocrLot: l.lot_no, ocrName: l.product_name,
        candidates: data.line_item_candidates[i] ?? [],
        warnings: l.warnings,
      })),
    )
  }, [data])

  const confirm = useMutation({
    mutationFn: () => {
      const body: CreatePurchaseReceiptRequest = {
        supplier_id: supplierId!,
        invoice_no: invoiceNo || undefined,
        received_at: receivedAt,
        lines: lines.map((l) => ({
          lot_no: l.lotNo,
          item_id: l.itemId!,
          warehouse_id: l.warehouseId!,
          qty: l.qty,
          unit_price: l.unitPrice,
          declared_line_total: l.declaredLineTotal === '' ? undefined : l.declaredLineTotal,
          expiry_date: l.expiryDate || undefined,
        })),
      }
      return apiPost<{ purchase_receipt_id: string }>(`/invoice-imports/${id}/confirm`, body)
    },
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['invoice-imports'] })
      navigate(`/alislar/${updated.purchase_receipt_id}`)
    },
    onError: (e) => setFormError(err(e)),
  })

  const discard = useMutation({
    mutationFn: () => apiPost(`/invoice-imports/${id}/discard`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoice-imports'] })
      navigate('/fatura-okuma')
    },
  })

  const createSupplier = useMutation({
    mutationFn: (body: { code: string; name: string }) =>
      apiPost<Supplier>('/suppliers', { ...body, supplier_type: 'material' }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ['suppliers'] })
      setSupplierId(s.id)
      closeNewSupplier()
    },
  })

  const remove = useMutation({
    mutationFn: () => apiDelete(`/invoice-imports/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoice-imports'] })
      navigate('/fatura-okuma')
    },
    onError: (e) => setFormError(err(e)),
  })

  const updateLine = (key: number, patch: Partial<LineForm>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  if (isLoading) return <HerdLoader />
  if (error) return <Alert color="red">{err(error)}</Alert>
  const r = data!

  const supplierOptions = suppliers.data?.items.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` })) ?? []
  const itemOptions = items.data?.items.map((i) => ({ value: i.id, label: `${i.name} (${i.code})` })) ?? []
  const warehouseOptions = warehouses.data?.items.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })) ?? []
  const uomOf = (itemId: string | null) => items.data?.items.find((i) => i.id === itemId)?.base_uom

  const linesValid = lines.length > 0 && lines.every((l) => l.lotNo && l.itemId && l.warehouseId && l.qty && l.unitPrice)
  const canConfirm = r.status === 'extracted' && !!supplierId && !!receivedAt && linesValid
  const readOnly = r.status !== 'extracted'

  return (
    <Stack>
      <Alert color="brand" variant="filled">
        {t('Bunlar OCR önerileridir. Onaylamadan hiçbir kayıt oluşturulmaz.')}
      </Alert>
      <PageHeader mb="xs" title={r.file_name}
        eyebrow={<><Anchor component={Link} to="/fatura-okuma" size="sm">{t('Fatura Okuma')}</Anchor> · {t('OCR önerisi')}</>}
        badges={<>
          <StatusText color={confidenceColor(r.overall_confidence)}>{t('Güven %{pct}', { pct: Math.round(r.overall_confidence * 100) })}</StatusText>
          <StatusText color={r.status === 'confirmed' ? 'brand' : r.status === 'discarded' ? 'gray' : 'gold'}>
            {r.status === 'confirmed' ? t('Onaylandı') : r.status === 'discarded' ? t('İptal edildi') : t('Öneri bekliyor')}
          </StatusText>
        </>} />

      {formError && <Alert color="red">{formError}</Alert>}
      {r.ocr.warnings.length > 0 && (
        <Alert color="gold" title={t('Belge düzeyinde uyarılar')}>
          {r.ocr.warnings.map(ocrWarning).join(' · ')}
        </Alert>
      )}

      <Grid>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card withBorder p={0} style={{ overflow: 'hidden' }}>
            {r.content_type === 'application/pdf' ? (
              <Text p="md" c="dimmed">{t('PDF önizlemesi desteklenmiyor — dosyayı indirerek kontrol edin.')}</Text>
            ) : (
              <Image src={apiFileURL(`/invoice-imports/${id}/file`)} fit="contain" fallbackSrc="" />
            )}
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 7 }}>
          <Card withBorder mb="sm">
            <Group grow mb="sm" align="flex-start">
              <div>
                <Group gap="xs" mb={4}>
                  <Text size="sm" fw={500}>{t('Tedarikçi')}</Text>
                  <ConfidenceBadge field={r.ocr.supplier_name} />
                </Group>
                <Select
                  placeholder={r.ocr.supplier_name.value ?? t('Tedarikçi seçin')}
                  searchable clearable disabled={readOnly}
                  data={supplierOptions}
                  value={supplierId}
                  onChange={setSupplierId}
                  styles={{ input: lowConfidenceStyle(r.ocr.supplier_name) }}
                />
                {r.supplier_candidates.length > 0 && (
                  <Group gap={4} mt={4}>
                    {r.supplier_candidates.map((c) => (
                      <Badge key={c.id} variant="outline" style={{ cursor: 'pointer' }} onClick={() => setSupplierId(c.id)}>
                        {c.name} (%{Math.round(c.score * 100)})
                      </Badge>
                    ))}
                  </Group>
                )}
                {!readOnly && (
                  <Button variant="subtle" size="compact-xs" mt={4} onClick={openNewSupplier}>{t('+ Yeni tedarikçi')}</Button>
                )}
              </div>
              <TextInput
                label={t('Fatura No')} disabled={readOnly}
                value={invoiceNo} onChange={(e) => setInvoiceNo(e.currentTarget.value)}
                rightSection={<ConfidenceBadge field={r.ocr.document_no} />} rightSectionWidth={90}
                styles={{ input: lowConfidenceStyle(r.ocr.document_no) }}
              />
            </Group>
            <TextInput
              type="date" label={t('Tarih')} required disabled={readOnly} w={220}
              value={receivedAt} onChange={(e) => setReceivedAt(e.currentTarget.value)}
              styles={{ input: lowConfidenceStyle(r.ocr.document_date) }}
            />
            <Text component="div" size="xs" c="dimmed" mt={4}>
              {t('Para birimi (öneri): {currency}', { currency: r.ocr.currency.value ?? '—' })} <ConfidenceBadge field={r.ocr.currency} />
              {' '}{t('— sistem tüm tutarları € olarak kaydeder.')}
            </Text>
          </Card>
        </Grid.Col>

        <Grid.Col span={12}>
          <Card withBorder mb="sm">
            <Text fw={500} mb="xs">{t('Satırlar')}</Text>
            <Table.ScrollContainer minWidth={1180} type="native">
            <Table filterable={false}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('Lot No')}</Table.Th>
                  <Table.Th>{t('Ürün')}</Table.Th>
                  <Table.Th>{t('Depo')}</Table.Th>
                  <Table.Th ta="right">{t('Miktar (ürünün birimiyle)')}</Table.Th>
                  <Table.Th ta="right">{t('Birim Fiyat')}</Table.Th>
                  <Table.Th ta="right">{t('Beyan Edilen Tutar')}</Table.Th>
                  <Table.Th>{t('SKT')}</Table.Th>
                  {!readOnly && <Table.Th></Table.Th>}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lines.map((l) => {
                  const computed = Number(l.qty) * Number(l.unitPrice)
                  const declared = l.declaredLineTotal === '' ? null : Number(l.declaredLineTotal)
                  const mismatch = declared !== null && Number.isFinite(computed) && Math.abs(computed - declared) > 0.02
                  return (
                    <Table.Tr key={l.key} bg={mismatch ? 'var(--mantine-color-red-light)' : undefined}>
                      <Table.Td>
                        <Group gap={4}>
                          <TextInput disabled={readOnly} value={l.lotNo} onChange={(e) => updateLine(l.key, { lotNo: e.currentTarget.value })}
                            w={120} styles={{ input: lowConfidenceStyle(l.ocrLot) }} />
                          {l.ocrLot && <ConfidenceBadge field={l.ocrLot} />}
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Select
                          placeholder={l.ocrName?.value ?? t('Ürün')} searchable disabled={readOnly}
                          data={itemOptions} value={l.itemId} onChange={(v) => updateLine(l.key, { itemId: v })}
                          nothingFoundMessage={t('Bu ürün kayıtlı değil, + Yeni ürün ile ekleyin')}
                          w={180} styles={{ input: lowConfidenceStyle(l.ocrName) }}
                        />
                        {l.candidates.length > 0 && (
                          <Group gap={4} mt={2}>
                            {l.candidates.map((c) => (
                              <Badge key={c.id} size="xs" variant="outline" style={{ cursor: 'pointer' }}
                                onClick={() => updateLine(l.key, { itemId: c.id })}>
                                {c.name}
                              </Badge>
                            ))}
                          </Group>
                        )}
                        {!readOnly && (
                          <Button variant="subtle" size="compact-xs" onClick={() => setNewItemForLine(l.key)}>{t('+ Yeni ürün')}</Button>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Select placeholder={t('Depo')} disabled={readOnly} data={warehouseOptions}
                          value={l.warehouseId} onChange={(v) => updateLine(l.key, { warehouseId: v })} w={140} />
                      </Table.Td>
                      <Table.Td>
                        <NumberInput disabled={readOnly} min={0} decimalScale={3} value={l.qty}
                          onChange={(v) => updateLine(l.key, { qty: String(v) })} w={130} ml="auto" hideControls
                          rightSection={<Text size="xs" c="dimmed">{uomOf(l.itemId) ?? ''}</Text>} rightSectionPointerEvents="none"
                          styles={{ input: lowConfidenceStyle(l.ocrQty) }} />
                      </Table.Td>
                      <Table.Td>
                        <NumberInput disabled={readOnly} min={0} decimalScale={4} value={l.unitPrice}
                          onChange={(v) => updateLine(l.key, { unitPrice: String(v) })} w={140} ml="auto" hideControls
                          rightSection={<Text size="xs" c="dimmed">€/{uomOf(l.itemId) ?? t('birim')}</Text>} rightSectionWidth={56} rightSectionPointerEvents="none"
                          styles={{ input: lowConfidenceStyle(l.ocrPrice) }} />
                      </Table.Td>
                      <Table.Td>
                        <NumberInput disabled={readOnly} min={0} decimalScale={4} value={l.declaredLineTotal}
                          onChange={(v) => updateLine(l.key, { declaredLineTotal: String(v) })} w={120} ml="auto"
                          styles={{ input: mismatch ? { borderColor: 'var(--mantine-color-red-6)', borderWidth: 2 } : lowConfidenceStyle(l.ocrTotal) }} />
                        {mismatch && <Text size="xs" c="red">{t('miktar×fiyat ≠ tutar')}</Text>}
                      </Table.Td>
                      <Table.Td>
                        <TextInput type="date" disabled={readOnly} value={l.expiryDate}
                          onChange={(e) => updateLine(l.key, { expiryDate: e.currentTarget.value })} w={140} />
                      </Table.Td>
                      {!readOnly && (
                        <Table.Td>
                          <ActionIcon color="red" variant="subtle" disabled={lines.length === 1} aria-label={t('Satırı sil')}
                            onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><IconX size={16} /></ActionIcon>
                        </Table.Td>
                      )}
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
            </Table.ScrollContainer>
            {!readOnly && (
              <Button size="compact-sm" variant="subtle" mt="sm" leftSection={<IconPlus size={14} />} onClick={() => setLines((ls) => [...ls, {
                key: nextKey++, lotNo: '', itemId: null, warehouseId: null, qty: '', unitPrice: '', declaredLineTotal: '',
                expiryDate: '', candidates: [], warnings: [],
              }])}>
                {t('Satır Ekle')}
              </Button>
            )}
          </Card>

          <Card withBorder mb="sm">
            <Button variant="subtle" size="xs" onClick={toggleRaw}>
              {rawOpened ? t('Ham OCR metnini gizle') : t('Ham OCR metnini göster')}
            </Button>
            {rawOpened && (
              <Text component="pre" size="xs" mt="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {r.ocr.raw_text || t('(metin okunamadı)')}
              </Text>
            )}
          </Card>

          {r.status === 'discarded' && (
            <Group justify="flex-end">
              <Button color="red" variant="subtle" leftSection={<IconTrash size={16} />} loading={remove.isPending} onClick={() => remove.mutate()}>{t('Belgeyi sil')}</Button>
            </Group>
          )}
          {!readOnly && (
            <Group justify="flex-end">
              <Button color="red" variant="subtle" leftSection={<IconTrash size={16} />} loading={remove.isPending} onClick={() => remove.mutate()}>{t('Belgeyi sil')}</Button>
              <Button loading={discard.isPending} onClick={() => discard.mutate()}>{t('Vazgeç')}</Button>
              <Button variant="filled" loading={confirm.isPending} disabled={!canConfirm} onClick={() => confirm.mutate()}>
                {t('Onayla ve alış fişi oluştur')}
              </Button>
            </Group>
          )}
          {r.status === 'confirmed' && r.purchase_receipt_id && (
            <Group justify="flex-end">
              <Button onClick={() => navigate(`/alislar/${r.purchase_receipt_id}`)}>{t('Alış Fişini Gör')}</Button>
            </Group>
          )}
        </Grid.Col>
      </Grid>

      <Modal opened={newSupplierOpened} onClose={closeNewSupplier} title={t('Yeni Tedarikçi')} size={640}>
        <NewSupplierForm onClose={closeNewSupplier} onSubmit={(b) => createSupplier.mutate(b)} loading={createSupplier.isPending} />
      </Modal>
      <NewItemModal opened={newItemForLine !== null} onClose={() => setNewItemForLine(null)}
        initialName={lines.find((l) => l.key === newItemForLine)?.ocrName?.value ?? undefined}
        onCreated={(it) => { if (newItemForLine !== null) updateLine(newItemForLine, { itemId: it.id }) }} />
    </Stack>
  )
}

function NewSupplierForm({ onClose, onSubmit, loading }: { onClose: () => void; onSubmit: (b: { code: string; name: string }) => void; loading: boolean }) {
  const { t } = useI18n()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  return (
    <Stack gap="sm">
      <FieldRow>
        <TextInput {...required(t('Kod'), !!code)} value={code} onChange={(e) => setCode(e.currentTarget.value)} />
        <TextInput {...required(t('Ad'), !!name)} value={name} onChange={(e) => setName(e.currentTarget.value)} />
      </FieldRow>
      <ModalFoot>
        <Button onClick={onClose}>{t('Vazgeç')}</Button>
        <Button variant="filled" disabled={!code || !name} loading={loading} onClick={() => onSubmit({ code, name })}>{t('Oluştur')}</Button>
      </ModalFoot>
    </Stack>
  )
}
