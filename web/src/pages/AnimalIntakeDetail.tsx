import {
  Alert, Anchor, Badge, Button, Card, Divider, Group, Modal, NumberInput,
  SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput,
} from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPrinter } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FieldRow, ModalFoot, required } from '../components/FormModal'
import { IntakeForecast } from '../components/IntakeForecast'
import { IntakePrintForecast } from '../components/IntakePrintForecast'
import { LotLink } from '../components/LotLink'
import { NewAnimalIntakeModal } from '../components/NewAnimalIntakeModal'
import { PageHeader } from '../components/Page'
import {
  CARCASS_STATE_LABEL, FAT_CLASS_LABEL, INTAKE_MODE_LABEL, INTAKE_STATUS,
  PRICE_BASIS_LABEL, SEX_LABEL, ageClassLabel, localDateTimeToUtcIso, speciesText, toLocalDateTimeInput,
} from '../lib/animalIntake'
import {
  ApiError, apiGet, apiPatch, apiPost,
  type AnimalIntake, type CarcassState, type CuttingOrder, type List, type Warehouse,
} from '../lib/api'
import { money, qty, unitCost } from '../lib/format'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import ChopScreen, { withChop } from '../components/ChopScreen'
import { t, useI18n } from '../lib/i18n'

function errMsg(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={600}>{value}</Text>
    </div>
  )
}

export default function AnimalIntakeDetail() {
  const { t, locale } = useI18n()
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [editOpened, editHandlers] = useDisclosure(false)
  const [receiveOpened, receiveHandlers] = useDisclosure(false)
  const [slaughterOpened, slaughterHandlers] = useDisclosure(false)
  const [cancelOpened, cancelHandlers] = useDisclosure(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const intakeQuery = useQuery({
    queryKey: ['animal-intake', id],
    queryFn: () => apiGet<AnimalIntake>(`/animal-intakes/${id}`),
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['animal-intake', id] })
    qc.invalidateQueries({ queryKey: ['animal-intake-forecast', id] })
    qc.invalidateQueries({ queryKey: ['animal-intakes'] })
  }

  const receiveLive = useMutation({
    mutationFn: () => apiPost<AnimalIntake>(`/animal-intakes/${id}/receive`, {}),
    onSuccess: () => { setActionError(null); invalidate() },
    onError: (e) => setActionError(errMsg(e)),
  })

  const createCuttingOrder = useMutation({
    meta: { quiet: true }, // kendi sahnesi var (ChopScreen)
    mutationFn: () => withChop(apiPost<CuttingOrder>(`/animal-intakes/${id}/cutting-order`, {})),
    onSuccess: (order) => {
      invalidate()
      navigate(`/parcalama/${order.id}`, { state: { noHerd: true } }) // sahnenin ardından sürü de çıkmasın
    },
    onError: (e) => setActionError(errMsg(e)),
  })

  if (intakeQuery.isLoading) return <HerdLoader />
  if (intakeQuery.error) return <Alert color="red">{errMsg(intakeQuery.error)}</Alert>
  const a = intakeQuery.data!

  const canEdit = a.status !== 'cancelled'
  const canReceive = a.status === 'draft'
  const canSlaughter = a.mode === 'live' && a.status === 'received'
  const canCancel = a.status === 'draft' || (a.mode === 'live' && a.status === 'received')
  const canCreateCutting = a.lot_id != null && a.cutting_order_id == null

  const purchaseFormula = a.price_basis === 'per_head'
    ? t('1 baş × {price}', { price: money(a.unit_price) })
    : `${qty(a.mode === 'live' ? a.live_weight_kg : a.carcass_weight_kg, 'kg')} × ${unitCost(a.unit_price)}`

  return (
    <Stack>
      {createCuttingOrder.isPending && <ChopScreen />}
      <div className="no-print">
        <PageHeader
          mb="xs"
          title={a.intake_no}
          eyebrow={<><Anchor component={Link} to="/hayvan-girisi" size="sm">{t('Hayvan Alımı')}</Anchor> · {speciesText(a.species, a.carcass_kind)} — {a.supplier_name}</>}
          badges={(
            <>
              <StatusText>{t(INTAKE_MODE_LABEL[a.mode])}</StatusText>
              <StatusText color={INTAKE_STATUS[a.status].color}>{t(INTAKE_STATUS[a.status].label)}</StatusText>
            </>
          )}
          actions={(
            <>
              <Button leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
                {t('Yazdır')}
              </Button>
              {canEdit && (
                <Button onClick={editHandlers.open}>{t('Düzenle')}</Button>
              )}
              {canReceive && (
                <Button
                  loading={receiveLive.isPending}
                  onClick={() => (a.mode === 'carcass' ? receiveHandlers.open() : receiveLive.mutate())}
                >
                  {t('Teslim al')}
                </Button>
              )}
              {canSlaughter && (
                <Button onClick={slaughterHandlers.open}>{t('Kesimi kaydet')}</Button>
              )}
              {canCancel && (
                <Button color="red" onClick={cancelHandlers.open}>{t('İptal')}</Button>
              )}
              {canCreateCutting && (
                <Button loading={createCuttingOrder.isPending} onClick={() => createCuttingOrder.mutate()}>
                  {t('Parçalama emri oluştur')}
                </Button>
              )}
              {a.cutting_order_id && (
                <Button component={Link} to={`/parcalama/${a.cutting_order_id}`}>
                  {t('Parçalama emrini aç ({no})', { no: a.cutting_order_no ?? '' })}
                </Button>
              )}
            </>
          )}
        />
      </div>

      {actionError && (
        <Alert color="red" className="no-print" withCloseButton onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      <Card withBorder className="intake-print-card">
        <Group justify="space-between" align="flex-start" mb="md">
          <div>
            <Text size="xs" c="dimmed">{t('HAYVAN ALIM FİŞİ')}</Text>
            <Text fz={22} fw={700}>{a.intake_no}</Text>
          </div>
          <Group gap="xs">
            <Badge variant="outline">{speciesText(a.species, a.carcass_kind)}</Badge>
            <StatusText>{t(INTAKE_MODE_LABEL[a.mode])}</StatusText>
            <StatusText color={INTAKE_STATUS[a.status].color}>{t(INTAKE_STATUS[a.status].label)}</StatusText>
          </Group>
        </Group>

        <SimpleGrid cols={{ base: 2, md: 4 }} mb="md">
          <Stat label={t('Tedarikçi')} value={a.supplier_name} />
          <Stat label={t('Fatura No')} value={a.invoice_no ?? '—'} />
          <Stat
            label={t('Lot No')}
            value={a.lot_no ? <LotLink lotId={a.lot_id} lotNo={a.lot_no} /> : a.manual_lot_no ?? t('Otomatik verilecek')}
          />
          <Stat label={t('Tartım tarihi')} value={new Date(a.weighed_at).toLocaleString(locale)} />
          <Stat
            label={t('Kesim tarihi')}
            value={a.slaughtered_at ? new Date(a.slaughtered_at).toLocaleString(locale) : '—'}
          />
          {a.mode === 'live' && (
            <Stat label={t('Canlı ağırlık')} value={qty(a.live_weight_kg, 'kg')} />
          )}
          <Stat
            label={t('Karkas ağırlığı')}
            value={a.carcass_weight_kg
              ? `${qty(a.carcass_weight_kg, 'kg')}${a.carcass_state ? ` (${t(CARCASS_STATE_LABEL[a.carcass_state])})` : ''}`
              : '—'}
          />
          <Stat label={t('Fiyat esası')} value={t(PRICE_BASIS_LABEL[a.price_basis])} />
          <Stat
            label={t('Birim fiyat')}
            value={a.price_basis === 'per_head'
              ? t('{price} / baş', { price: money(a.unit_price) })
              : t('{price} / kg', { price: unitCost(a.unit_price) })}
          />
        </SimpleGrid>

        <Divider label={t('Maliyet Dökümü')} labelPosition="left" mb="sm" />

        <Table withTableBorder mb="md">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Kalem')}</Table.Th>
              <Table.Th>{t('Hesap')}</Table.Th>
              <Table.Th ta="right">{t('Tutar')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            <Table.Tr>
              <Table.Td>{t('Alış')}</Table.Td>
              <Table.Td>{purchaseFormula}</Table.Td>
              <Table.Td ta="right">{money(a.total_price)}</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td>{t('Nakliye')}</Table.Td>
              <Table.Td>—</Table.Td>
              <Table.Td ta="right">{a.transport_cost != null ? money(a.transport_cost) : '—'}</Table.Td>
            </Table.Tr>
            {(a.mode === 'live' || a.slaughter_cost != null) && (
              <Table.Tr>
                <Table.Td>{t('Kesimhane')}</Table.Td>
                <Table.Td>—</Table.Td>
                <Table.Td ta="right">{a.slaughter_cost != null ? money(a.slaughter_cost) : '—'}</Table.Td>
              </Table.Tr>
            )}
            <Table.Tr>
              <Table.Td fw={700} colSpan={2}>{t('Toplam maliyet')}</Table.Td>
              <Table.Td ta="right" fw={700}>{money(a.total_cost)}</Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>

        <SimpleGrid cols={{ base: 2, md: 4 }} mb="md">
          <Stat label={t('Cinsiyet')} value={a.sex ? t(SEX_LABEL[a.sex]) : '—'} />
          <Stat label={t('Yaş sınıfı')} value={a.age_class ? ageClassLabel(a.species, a.age_class, a.sex) : '—'} />
          <Stat label={t('Yağlılık')} value={a.fat_class ? t(FAT_CLASS_LABEL[a.fat_class]) : '—'} />
          <Stat label={t('Not')} value={a.note ?? '—'} />
        </SimpleGrid>

        {a.status !== 'cancelled' && <IntakePrintForecast intake={a} />}

        {(a.lot_id || a.purchase_receipt_id || a.cutting_order_id) && (
          <>
            <Divider label={t('Bağlantılar')} labelPosition="left" mb="sm" />
            <SimpleGrid cols={{ base: 1, md: 3 }}>
              <Stat
                label={t('Karkas Lotu')}
                value={a.lot_no ? <LotLink lotId={a.lot_id} lotNo={a.lot_no} /> : '—'}
              />
              <Stat
                label={t('Alış Fişi')}
                value={a.purchase_receipt_id ? <Link to={`/alislar/${a.purchase_receipt_id}`}>{a.purchase_doc_no}</Link> : '—'}
              />
              <Stat
                label={t('Parçalama Emri')}
                value={a.cutting_order_id ? <Link to={`/parcalama/${a.cutting_order_id}`}>{a.cutting_order_no}</Link> : '—'}
              />
            </SimpleGrid>
          </>
        )}
      </Card>

      {a.status !== 'cancelled' && (
        <div className="no-print">
          <IntakeForecast intake={a} />
        </div>
      )}

      <NewAnimalIntakeModal opened={editOpened} onClose={editHandlers.close} intake={a} />
      <ReceiveModal opened={receiveOpened} onClose={receiveHandlers.close} intake={a} onDone={invalidate} />
      <SlaughterModal opened={slaughterOpened} onClose={slaughterHandlers.close} intake={a} onDone={invalidate} />
      <CancelModal opened={cancelOpened} onClose={cancelHandlers.close} intake={a} onDone={invalidate} />
    </Stack>
  )
}

function ReceiveModal({
  opened,
  onClose,
  intake,
  onDone,
}: {
  opened: boolean
  onClose: () => void
  intake: AnimalIntake
  onDone: () => void
}) {
  const { t } = useI18n()
  const [warehouseId, setWarehouseId] = useState<string | null>(null)
  const [lotNo, setLotNo] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const intakeRef = useRef(intake)
  intakeRef.current = intake
  const warehouses = useQuery({
    queryKey: ['warehouses', 'internal'],
    queryFn: () => apiGet<List<Warehouse>>('/warehouses', { warehouse_type: 'internal' }),
    enabled: opened,
  })

  useEffect(() => {
    if (!opened) return
    setWarehouseId(null)
    setLotNo(intakeRef.current.manual_lot_no ?? '')
    setFormError(null)
  }, [opened, intake.id])

  const submit = useMutation({
    mutationFn: async () => {
      const nextLotNo = lotNo.trim() || null
      if (nextLotNo === null && intake.manual_lot_no) {
        await apiPatch<AnimalIntake>(`/animal-intakes/${intake.id}`, { manual_lot_no: null })
      }
      return apiPost<AnimalIntake>(`/animal-intakes/${intake.id}/receive`, {
        warehouse_id: warehouseId,
        lot_no: nextLotNo,
      })
    },
    onSuccess: () => { onDone(); onClose() },
    onError: (e) => setFormError(errMsg(e)),
  })

  return (
    <Modal opened={opened} onClose={onClose} title={t('Kesilmiş Fişi Teslim Al')} size={640}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        <Text size="xs" c="dimmed">
          {t('Teslim alınınca seçilen depoda {weight} karkas lotu ve alış fişi oluşturulur.', { weight: qty(intake.carcass_weight_kg, 'kg') })}
        </Text>
        <FieldRow>
          <Select
            {...required(t('Depo'), !!warehouseId)}
            placeholder={t('Depo seçin')}
            data={warehouses.data?.items.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })) ?? []}
            value={warehouseId}
            onChange={setWarehouseId}
          />
          <LotNoInput value={lotNo} onChange={setLotNo} />
        </FieldRow>
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" disabled={!warehouseId} loading={submit.isPending} onClick={() => submit.mutate()}>
            {t('Teslim al')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}

function SlaughterModal({
  opened,
  onClose,
  intake,
  onDone,
}: {
  opened: boolean
  onClose: () => void
  intake: AnimalIntake
  onDone: () => void
}) {
  const { t } = useI18n()
  const [carcassWeightKg, setCarcassWeightKg] = useState('')
  const [carcassState, setCarcassState] = useState<CarcassState>('cold')
  const [slaughteredAt, setSlaughteredAt] = useState(() => toLocalDateTimeInput())
  const [slaughterCost, setSlaughterCost] = useState('')
  const [warehouseId, setWarehouseId] = useState<string | null>(null)
  const [lotNo, setLotNo] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const intakeRef = useRef(intake)
  intakeRef.current = intake
  const warehouses = useQuery({
    queryKey: ['warehouses', 'internal'],
    queryFn: () => apiGet<List<Warehouse>>('/warehouses', { warehouse_type: 'internal' }),
    enabled: opened,
  })

  useEffect(() => {
    if (!opened) return
    const current = intakeRef.current
    setCarcassWeightKg('')
    setCarcassState('cold')
    setSlaughteredAt(toLocalDateTimeInput())
    setSlaughterCost(current.slaughter_cost ?? '')
    setWarehouseId(null)
    setLotNo(current.manual_lot_no ?? '')
    setFormError(null)
  }, [opened, intake.id])

  const submit = useMutation({
    mutationFn: async () => {
      const nextLotNo = lotNo.trim() || null
      if (nextLotNo === null && intake.manual_lot_no) {
        await apiPatch<AnimalIntake>(`/animal-intakes/${intake.id}`, { manual_lot_no: null })
      }
      return apiPost<AnimalIntake>(`/animal-intakes/${intake.id}/slaughter`, {
        carcass_weight_kg: carcassWeightKg,
        carcass_state: carcassState,
        slaughtered_at: localDateTimeToUtcIso(slaughteredAt),
        slaughter_cost: slaughterCost === '' ? null : slaughterCost,
        warehouse_id: warehouseId!,
        lot_no: nextLotNo,
      })
    },
    onSuccess: () => { onDone(); onClose() },
    onError: (e) => setFormError(errMsg(e)),
  })

  const weightValid = Number(carcassWeightKg) > 0
  const valid = weightValid && !!slaughteredAt && !!warehouseId

  return (
    // Temadaki 'pop' ölçeklemesi SegmentedControl göstergesini kaydırır.
    <Modal opened={opened} onClose={onClose} title={t('Kesimi Kaydet')} size={720} transitionProps={{ transition: 'fade' }}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        <FieldRow>
          <NumberInput
            {...required(t('Karkas ağırlığı (kg)'), weightValid)}
            min={0}
            max={2000}
            decimalScale={3}
            hideControls
            value={carcassWeightKg}
            onChange={(v) => setCarcassWeightKg(String(v))}
          />
          <div>
            <Group justify="space-between" mb={4} gap="xs" wrap="nowrap">
              <Text size="sm" fw={500}>{t('Karkas durumu')}</Text>
              {carcassState === 'hot' && <Text size="xs" c="dimmed">{t('%2 soğuma firesi')}</Text>}
            </Group>
            <SegmentedControl
              fullWidth
              value={carcassState}
              onChange={(v) => setCarcassState(v as CarcassState)}
              data={[
                { value: 'cold', label: t(CARCASS_STATE_LABEL.cold) },
                { value: 'hot', label: t(CARCASS_STATE_LABEL.hot) },
              ]}
            />
          </div>
          <TextInput
            {...required(t('Kesim zamanı'), !!slaughteredAt)}
            type="datetime-local"
            value={slaughteredAt}
            onChange={(e) => setSlaughteredAt(e.currentTarget.value)}
          />
          <NumberInput
            label={t('Kesimhane ücreti (€, isteğe bağlı)')}
            min={0}
            decimalScale={2}
            hideControls
            value={slaughterCost}
            onChange={(v) => setSlaughterCost(String(v))}
          />
          <Select
            {...required(t('Depo'), !!warehouseId)}
            placeholder={t('Depo seçin')}
            data={warehouses.data?.items.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })) ?? []}
            value={warehouseId}
            onChange={setWarehouseId}
          />
          <LotNoInput value={lotNo} onChange={setLotNo} />
        </FieldRow>
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" disabled={!valid} loading={submit.isPending} onClick={() => submit.mutate()}>
            {t('Kesimi kaydet')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}

// Faturadaki lot no; boşsa sunucu KZ-/DN-YYYY-NNN üretir, var olan bir numara 409 döner.
function LotNoInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n()
  return (
    <TextInput
      label={t('Faturadaki Lot No')}
      placeholder={t('Boşsa otomatik')}
      maxLength={40}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
    />
  )
}

function CancelModal({
  opened,
  onClose,
  intake,
  onDone,
}: {
  opened: boolean
  onClose: () => void
  intake: AnimalIntake
  onDone: () => void
}) {
  const { t } = useI18n()
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (opened) setFormError(null)
  }, [opened])

  const submit = useMutation({
    mutationFn: () => apiPost<AnimalIntake>(`/animal-intakes/${intake.id}/cancel`, {}),
    onSuccess: () => { onDone(); onClose() },
    onError: (e) => setFormError(errMsg(e)),
  })
  return (
    <Modal opened={opened} onClose={onClose} title={t('Fişi İptal Et ({no})', { no: intake.intake_no })}>
      <Stack>
        {formError && <Alert color="red">{formError}</Alert>}
        <Text size="sm">
          {t('Bu hayvan alım fişi iptal edilecek. İptal edilen fiş tekrar açılamaz ve tahmin hesaplanmaz.')}
        </Text>
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" color="red" loading={submit.isPending} onClick={() => submit.mutate()}>
            {t('İptal et')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
