import {
  Alert, Button, Group, Modal, NumberInput, SegmentedControl,
  Select, SimpleGrid, Stack, Text, Textarea, TextInput,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import fatSvg from '../assets/fat/fat.svg?raw'
import leanSvg from '../assets/fat/lean.svg?raw'
import mediumSvg from '../assets/fat/medium.svg?raw'
import {
  CARCASS_KIND_LABEL, CARCASS_STATE_LABEL, PRICE_BASIS_LABEL, SEX_LABEL, SPECIES_LABEL,
  ageClassLabel, computeIntakePreview, localDateTimeToUtcIso, toLocalDateTimeInput,
} from '../lib/animalIntake'
import {
  ApiError, apiGet, apiPatch, apiPost,
  type AgeClass, type AnimalIntake, type AnimalIntakeMode, type AnimalSex, type AnimalSpecies,
  type CarcassKind, type CarcassState,
  type CreateAnimalIntakeRequest, type FatClass, type List, type PatchAnimalIntakeRequest,
  type PriceBasis, type Supplier,
} from '../lib/api'
import { money } from '../lib/format'
import { ModalFoot, RequiredLabel } from './FormModal'
import { InlineSvg } from './InlineSvg'
import { t, useI18n } from '../lib/i18n'

function errMsg(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

// Ondalık karşılaştırması için sondaki gereksiz sıfırları normalize eder ("11.5000" == "11.5").
function normDec(v: string | null | undefined): string {
  if (v == null || v === '') return ''
  const s = v.trim().replace(',', '.')
  if (!s.includes('.')) return s
  return s.replace(/\.?0+$/, '')
}

export function NewAnimalIntakeModal({
  opened,
  onClose,
  intake,
}: {
  opened: boolean
  onClose: () => void
  intake?: AnimalIntake
}) {
  const { t } = useI18n()
  const isEdit = !!intake
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={isEdit ? t('Fişi Düzenle ({no})', { no: intake.intake_no }) : t('Yeni Hayvan Alımı')}
      size={1040}
      // Temadaki 'pop' ölçeklemesi SegmentedControl göstergesini kaydırır.
      transitionProps={{ transition: 'fade' }}
    >
      <AnimalIntakeForm opened={opened} onClose={onClose} intake={intake} />
    </Modal>
  )
}

function AnimalIntakeForm({
  opened,
  onClose,
  intake,
}: {
  opened: boolean
  onClose: () => void
  intake?: AnimalIntake
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()
  // Yaş ve yağlılık seçenekleri dar ekranda yan yana sığmaz.
  const narrow = useMediaQuery('(max-width: 48em)')
  const isEdit = !!intake

  // Hayvan hep kesilmiş (karkas) alınır; canlı alanlar yalnızca API ile açılmış canlı fişi düzenlerken görünür.
  const [mode, setMode] = useState<AnimalIntakeMode>('carcass')
  const [species, setSpecies] = useState<AnimalSpecies>('lamb')
  const [carcassKind, setCarcassKind] = useState<CarcassKind>('bone_in')
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [invoiceNo, setInvoiceNo] = useState('')
  const [manualLotNo, setManualLotNo] = useState('')
  const [weighedAt, setWeighedAt] = useState(() => toLocalDateTimeInput())
  const [liveWeightKg, setLiveWeightKg] = useState('')
  const [carcassWeightKg, setCarcassWeightKg] = useState('')
  const [carcassState, setCarcassState] = useState<CarcassState>('cold')
  const [priceBasis, setPriceBasis] = useState<PriceBasis>('per_kg')
  const [unitPrice, setUnitPrice] = useState('')
  const [transportCost, setTransportCost] = useState('')
  const [slaughterCost, setSlaughterCost] = useState('')
  const [sex, setSex] = useState<string>('')
  const [ageClass, setAgeClass] = useState<string>('')
  const [fatClass, setFatClass] = useState<string>('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const intakeRef = useRef(intake)
  intakeRef.current = intake
  const suppliers = useQuery({
    queryKey: ['suppliers', 'livestock'],
    queryFn: () => apiGet<List<Supplier>>('/suppliers', { supplier_type: 'livestock', limit: '200' }),
    enabled: opened,
  })

  useEffect(() => {
    if (!opened) return
    const current = intakeRef.current
    setFormError(null)
    if (current) {
      setMode(current.mode)
      setSpecies(current.species)
      setCarcassKind(current.carcass_kind ?? 'bone_in')
      setSupplierId(current.supplier_id)
      setInvoiceNo(current.invoice_no ?? '')
      setManualLotNo(current.manual_lot_no ?? '')
      setWeighedAt(toLocalDateTimeInput(current.weighed_at))
      setLiveWeightKg(current.live_weight_kg ?? '')
      setCarcassWeightKg(current.carcass_weight_kg ?? '')
      setCarcassState(current.carcass_state ?? 'cold')
      setPriceBasis(current.price_basis)
      setUnitPrice(current.unit_price)
      setTransportCost(current.transport_cost ?? '')
      setSlaughterCost(current.slaughter_cost ?? '')
      setSex(current.sex ?? '')
      setAgeClass(current.age_class ?? '')
      setFatClass(current.fat_class ?? '')
      setNote(current.note ?? '')
    } else {
      setMode('carcass')
      setSpecies('lamb')
      setCarcassKind('bone_in')
      setSupplierId(null)
      setInvoiceNo('')
      setManualLotNo('')
      setWeighedAt(toLocalDateTimeInput())
      setLiveWeightKg('')
      setCarcassWeightKg('')
      setCarcassState('cold')
      setPriceBasis('per_kg')
      setUnitPrice('')
      setTransportCost('')
      setSlaughterCost('')
      setSex('')
      setAgeClass('')
      setFatClass('')
      setNote('')
    }
  }, [opened, intake?.id])

  // Bölüm 4.3 PATCH izinleri:
  // - draft: mode hariç tüm alanlar
  // - live + received (lotsuz): gözlemler, transport_cost, slaughter_cost, manual_lot_no, note
  // - lot oluşmuş: yalnızca gözlemler ve note
  const canEditBase = !intake || intake.status === 'draft'
  const canEditCosts = !intake || intake.status === 'draft' || (intake.mode === 'live' && intake.status === 'received')
  const canEditObs = !intake || intake.status !== 'cancelled'

  const preview = computeIntakePreview({
    mode,
    priceBasis,
    liveWeightKg,
    carcassWeightKg,
    unitPrice,
    transportCost,
    slaughterCost,
  })

  const kind = species === 'beef' ? carcassKind : null
  const lotNo = manualLotNo.trim() || null

  const save = useMutation({
    mutationFn: async () => {
      if (!intake) {
        const weighedIso = localDateTimeToUtcIso(weighedAt)
        const body: CreateAnimalIntakeRequest = {
          mode,
          species,
          carcass_kind: kind,
          supplier_id: supplierId!,
          invoice_no: invoiceNo.trim() || null,
          manual_lot_no: lotNo,
          weighed_at: weighedIso,
          live_weight_kg: mode === 'live' ? liveWeightKg : null,
          carcass_weight_kg: mode === 'carcass' ? carcassWeightKg : null,
          carcass_state: mode === 'carcass' ? carcassState : null,
          price_basis: priceBasis,
          unit_price: unitPrice,
          transport_cost: transportCost === '' ? null : transportCost,
          slaughter_cost: mode === 'live' && slaughterCost !== '' ? slaughterCost : null,
          sex: (sex || null) as AnimalSex | null,
          age_class: (ageClass || null) as AgeClass | null,
          fat_class: (fatClass || null) as FatClass | null,
          note: note.trim() || null,
        }
        return apiPost<AnimalIntake>('/animal-intakes', body)
      }

      const patch: PatchAnimalIntakeRequest = {}
      if (canEditBase) {
        if (species !== intake.species) patch.species = species
        if (kind !== intake.carcass_kind) patch.carcass_kind = kind
        if (supplierId && supplierId !== intake.supplier_id) patch.supplier_id = supplierId
        const inv = invoiceNo.trim() || null
        if (inv !== (intake.invoice_no ?? null)) patch.invoice_no = inv
        if (weighedAt !== toLocalDateTimeInput(intake.weighed_at)) {
          const iso = localDateTimeToUtcIso(weighedAt)
          if (iso) patch.weighed_at = iso
        }
        if (mode === 'live' && normDec(liveWeightKg) !== normDec(intake.live_weight_kg)) {
          patch.live_weight_kg = liveWeightKg
        }
        if (mode === 'carcass') {
          if (normDec(carcassWeightKg) !== normDec(intake.carcass_weight_kg)) {
            patch.carcass_weight_kg = carcassWeightKg
          }
          if (carcassState !== intake.carcass_state) patch.carcass_state = carcassState
        }
        if (priceBasis !== intake.price_basis) patch.price_basis = priceBasis
        if (normDec(unitPrice) !== normDec(intake.unit_price)) patch.unit_price = unitPrice
      }
      if (canEditCosts) {
        if (lotNo !== (intake.manual_lot_no ?? null)) patch.manual_lot_no = lotNo
        const nextTransport = transportCost === '' ? null : transportCost
        if (normDec(nextTransport) !== normDec(intake.transport_cost)) patch.transport_cost = nextTransport
        if (mode === 'live') {
          const nextSlaughter = slaughterCost === '' ? null : slaughterCost
          if (normDec(nextSlaughter) !== normDec(intake.slaughter_cost)) patch.slaughter_cost = nextSlaughter
        }
      }
      if (canEditObs) {
        const nextSex = (sex || null) as AnimalSex | null
        if (nextSex !== (intake.sex ?? null)) patch.sex = nextSex
        const nextAge = (ageClass || null) as AgeClass | null
        if (nextAge !== (intake.age_class ?? null)) patch.age_class = nextAge
        const nextFat = (fatClass || null) as FatClass | null
        if (nextFat !== (intake.fat_class ?? null)) patch.fat_class = nextFat
        const nextNote = note.trim() || null
        if (nextNote !== (intake.note ?? null)) patch.note = nextNote
      }

      if (Object.keys(patch).length === 0) return intake
      return apiPatch<AnimalIntake>(`/animal-intakes/${intake.id}`, patch)
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['animal-intakes'] })
      if (isEdit) {
        qc.invalidateQueries({ queryKey: ['animal-intake', saved.id] })
        qc.invalidateQueries({ queryKey: ['animal-intake-forecast', saved.id] })
        onClose()
      } else {
        onClose()
        navigate(`/hayvan-girisi/${saved.id}`)
      }
    },
    onError: (e) => setFormError(errMsg(e)),
  })

  const supplierOptions = suppliers.data?.items.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` })) ?? []
  const unitLabel = priceBasis === 'per_head'
    ? t('€/baş')
    : mode === 'live'
      ? t('€/kg canlı')
      : t('€/kg karkas')
  const supplierFilled = !!supplierId
  const weighedFilled = !!weighedAt
  const weightValid = mode === 'live' ? liveWeightKg !== '' && Number(liveWeightKg) > 0 : carcassWeightKg !== '' && Number(carcassWeightKg) > 0
  const unitPriceValid = unitPrice !== '' && !Number.isNaN(Number(unitPrice)) && Number(unitPrice) >= 0
  const canSubmit = supplierFilled && weighedFilled && weightValid && unitPriceValid && (!isEdit || canEditObs)

  return (
    <Stack gap="sm">
      {formError && <Alert color="red">{formError}</Alert>}

      {isEdit && !canEditBase && (
        <Text size="xs" c="dimmed">
          {intake.lot_id
            ? t('Lot oluştuğu için yalnızca gözlemler ve not değiştirilebilir.')
            : t('Teslim alındığı için yalnızca maliyetler, lot no, gözlemler ve not değiştirilebilir.')}
        </Text>
      )}

      <div className="modal-grid">
        <div className="modal-col">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
            <div>
              <Text size="sm" fw={500} mb={4}>{t('Hayvan türü')}</Text>
              <SegmentedControl
                fullWidth
                disabled={!canEditBase}
                value={species}
                onChange={(v) => setSpecies(v as AnimalSpecies)}
                data={[
                  { value: 'lamb', label: t(SPECIES_LABEL.lamb) },
                  { value: 'beef', label: t(SPECIES_LABEL.beef) },
                ]}
              />
            </div>
            {species === 'beef' && (
              <div>
                <Text size="sm" fw={500} mb={4}>{t('Karkas tipi')}</Text>
                <SegmentedControl
                  fullWidth
                  disabled={!canEditBase}
                  value={carcassKind}
                  onChange={(v) => setCarcassKind(v as CarcassKind)}
                  data={[
                    { value: 'bone_in', label: t(CARCASS_KIND_LABEL.bone_in) },
                    { value: 'boneless', label: t(CARCASS_KIND_LABEL.boneless) },
                  ]}
                />
              </div>
            )}
          </SimpleGrid>

          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
            <Select
              label={<RequiredLabel label={t('Tedarikçi')} filled={supplierFilled} />}
              placeholder={t('Hayvan tedarikçisi seçin')}
              required
              withAsterisk={false}
              searchable
              disabled={!canEditBase}
              data={supplierOptions}
              value={supplierId}
              onChange={setSupplierId}
              nothingFoundMessage={t('Hayvan (livestock) tedarikçisi yok')}
            />
            <TextInput
              label={t('Fatura No')}
              placeholder="HY-F-0105"
              maxLength={60}
              disabled={!canEditBase}
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.currentTarget.value)}
            />
          </SimpleGrid>

          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
            <TextInput
              label={t('Faturadaki Lot No')}
              placeholder={species === 'beef' ? t('Boşsa otomatik (DN-YYYY-NNN)') : t('Boşsa otomatik (KZ-YYYY-NNN)')}
              maxLength={40}
              disabled={!canEditCosts}
              value={manualLotNo}
              onChange={(e) => setManualLotNo(e.currentTarget.value)}
            />
            <TextInput
              type="datetime-local"
              label={<RequiredLabel label={t('Tartım zamanı')} filled={weighedFilled} />}
              required
              withAsterisk={false}
              disabled={!canEditBase}
              value={weighedAt}
              onChange={(e) => setWeighedAt(e.currentTarget.value)}
            />
          </SimpleGrid>

          {mode === 'carcass' ? (
            <>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
                <NumberInput
                  label={<RequiredLabel label={t('Karkas ağırlığı (kg)')} filled={weightValid} />}
                  required
                  withAsterisk={false}
                  min={0}
                  max={2000}
                  decimalScale={3}
                  hideControls
                  disabled={!canEditBase}
                  value={carcassWeightKg}
                  onChange={(v) => setCarcassWeightKg(String(v))}
                />
                <div>
                  <Group justify="space-between" mb={4} gap="xs" wrap="nowrap">
                    <Text size="sm" fw={500}>{t('Karkas durumu')}</Text>
                    {carcassState === 'hot' && (
                      <Text size="xs" c="dimmed">{t('%2 soğuma firesi')}</Text>
                    )}
                  </Group>
                  <SegmentedControl
                    fullWidth
                    disabled={!canEditBase}
                    value={carcassState}
                    onChange={(v) => setCarcassState(v as CarcassState)}
                    data={[
                      { value: 'cold', label: t(CARCASS_STATE_LABEL.cold) },
                      { value: 'hot', label: t(CARCASS_STATE_LABEL.hot) },
                    ]}
                  />
                </div>
              </SimpleGrid>

              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
                <div>
                  <Text size="sm" fw={500} mb={4}>{t('Fiyat esası')}</Text>
                  <SegmentedControl
                    fullWidth
                    disabled={!canEditBase}
                    value={priceBasis}
                    onChange={(v) => setPriceBasis(v as PriceBasis)}
                    data={[
                      { value: 'per_kg', label: t(PRICE_BASIS_LABEL.per_kg) },
                      { value: 'per_head', label: t(PRICE_BASIS_LABEL.per_head) },
                    ]}
                  />
                </div>
                <NumberInput
                  label={<RequiredLabel label={t('Birim fiyat ({unit})', { unit: unitLabel })} filled={unitPriceValid} />}
                  required
                  withAsterisk={false}
                  min={0}
                  decimalScale={priceBasis === 'per_head' ? 2 : 4}
                  hideControls
                  disabled={!canEditBase}
                  value={unitPrice}
                  onChange={(v) => setUnitPrice(String(v))}
                />
              </SimpleGrid>

              <NumberInput
                label={t('Nakliye (€, isteğe bağlı)')}
                min={0}
                decimalScale={2}
                hideControls
                disabled={!canEditCosts}
                value={transportCost}
                onChange={(v) => setTransportCost(String(v))}
              />
            </>
          ) : (
            <>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
                <NumberInput
                  label={<RequiredLabel label={t('Canlı ağırlık (kg)')} filled={weightValid} />}
                  required
                  withAsterisk={false}
                  min={0}
                  max={3000}
                  decimalScale={3}
                  hideControls
                  disabled={!canEditBase}
                  value={liveWeightKg}
                  onChange={(v) => setLiveWeightKg(String(v))}
                />
                <NumberInput
                  label={t('Kesimhane ücreti (€, isteğe bağlı)')}
                  min={0}
                  decimalScale={2}
                  hideControls
                  disabled={!canEditCosts}
                  value={slaughterCost}
                  onChange={(v) => setSlaughterCost(String(v))}
                />
              </SimpleGrid>

              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
                <div>
                  <Text size="sm" fw={500} mb={4}>{t('Fiyat esası')}</Text>
                  <SegmentedControl
                    fullWidth
                    disabled={!canEditBase}
                    value={priceBasis}
                    onChange={(v) => setPriceBasis(v as PriceBasis)}
                    data={[
                      { value: 'per_kg', label: t(PRICE_BASIS_LABEL.per_kg) },
                      { value: 'per_head', label: t(PRICE_BASIS_LABEL.per_head) },
                    ]}
                  />
                </div>
                <NumberInput
                  label={<RequiredLabel label={t('Birim fiyat ({unit})', { unit: unitLabel })} filled={unitPriceValid} />}
                  required
                  withAsterisk={false}
                  min={0}
                  decimalScale={priceBasis === 'per_head' ? 2 : 4}
                  hideControls
                  disabled={!canEditBase}
                  value={unitPrice}
                  onChange={(v) => setUnitPrice(String(v))}
                />
              </SimpleGrid>

              <NumberInput
                label={t('Nakliye (€, isteğe bağlı)')}
                min={0}
                decimalScale={2}
                hideControls
                disabled={!canEditCosts}
                value={transportCost}
                onChange={(v) => setTransportCost(String(v))}
              />
            </>
          )}
        </div>

        <div className="modal-col modal-side">
          <Text size="xs" fw={600} tt="uppercase" c="dimmed">{t('Hayvana bakarak (isteğe bağlı)')}</Text>

          <div>
            <Text size="sm" fw={500} mb={4}>{t('Cinsiyet')}</Text>
            <SegmentedControl
              fullWidth
              disabled={!canEditObs}
              value={sex}
              onChange={setSex}
              data={[
                { value: 'male', label: t(SEX_LABEL.male) },
                { value: 'female', label: t(SEX_LABEL.female) },
                { value: '', label: t('Bilmiyorum') },
              ]}
            />
          </div>

          <div>
            <Text size="sm" fw={500} mb={4}>{t('Yaş sınıfı')}</Text>
            <SegmentedControl
              fullWidth
              orientation={narrow || species === 'beef' ? 'vertical' : 'horizontal'} // dana adları uzun, yan yana sığmaz
              disabled={!canEditObs}
              value={ageClass}
              onChange={setAgeClass}
              data={[
                { value: 'young', label: ageClassLabel(species, 'young', sex as AnimalSex | '') },
                { value: 'yearling', label: ageClassLabel(species, 'yearling', sex as AnimalSex | '') },
                { value: 'adult', label: ageClassLabel(species, 'adult', sex as AnimalSex | '') },
                { value: '', label: t('Bilmiyorum') },
              ]}
            />
          </div>

          <div>
            <Text size="sm" fw={500} mb={4}>{t('Yağlılık')}</Text>
            <SegmentedControl
              fullWidth
              orientation={narrow ? 'vertical' : 'horizontal'}
              disabled={!canEditObs}
              value={fatClass}
              onChange={setFatClass}
              data={[
                {
                  value: 'lean',
                  label: (
                    <Group gap={4} justify="center" wrap="nowrap">
                      <InlineSvg svg={leanSvg} width={28} height={20} />
                      <span>{t('Az yağlı')}</span>
                    </Group>
                  ),
                },
                {
                  value: 'medium',
                  label: (
                    <Group gap={4} justify="center" wrap="nowrap">
                      <InlineSvg svg={mediumSvg} width={28} height={20} />
                      <span>{t('Orta')}</span>
                    </Group>
                  ),
                },
                {
                  value: 'fat',
                  label: (
                    <Group gap={4} justify="center" wrap="nowrap">
                      <InlineSvg svg={fatSvg} width={28} height={20} />
                      <span>{t('Yağlı')}</span>
                    </Group>
                  ),
                },
                { value: '', label: t('Bilmiyorum') },
              ]}
            />
          </div>

          <Textarea
            label={t('Not')}
            maxLength={500}
            minRows={2}
            autosize
            maxRows={3}
            disabled={!canEditObs}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
          />
        </div>
      </div>

      <ModalFoot summary={t('Toplam alış: {price} · Toplam maliyet: {cost}', { price: money(preview.totalPrice), cost: money(preview.totalCost) })}>
        <Button onClick={onClose}>{t('Vazgeç')}</Button>
        <Button variant="filled" loading={save.isPending} disabled={!canSubmit} onClick={() => save.mutate()}>
          {t('Kaydet')}
        </Button>
      </ModalFoot>
    </Stack>
  )
}
