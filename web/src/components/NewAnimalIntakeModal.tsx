import {
  Alert, Button, Divider, Group, Modal, NumberInput, Paper, SegmentedControl,
  Select, Stack, Text, Textarea, TextInput,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AGE_CLASS_LABEL, CARCASS_STATE_LABEL, INTAKE_MODE_LABEL, PRICE_BASIS_LABEL, SEX_LABEL,
  computeIntakePreview, localDateTimeToUtcIso, toLocalDateTimeInput,
} from '../lib/animalIntake'
import {
  ApiError, apiGet, apiPatch, apiPost,
  type AgeClass, type AnimalIntake, type AnimalIntakeMode, type AnimalSex, type CarcassState,
  type CreateAnimalIntakeRequest, type FatClass, type List, type PatchAnimalIntakeRequest,
  type PriceBasis, type Supplier,
} from '../lib/api'
import { money } from '../lib/format'
import { InlineSvg } from './InlineSvg'

// Geçici karkas kesit çizimleri; Kişi 3'ün web/src/assets/fat/{lean,medium,fat}.svg dosyaları
// main'e gelince `?raw` importları ile değiştirilir (Bölüm 7.2).
const TEMP_FAT_SVGS: Record<FatClass, string> = {
  lean: '<svg viewBox="0 0 96 64" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="6" y="10" width="84" height="44" rx="14" stroke="currentColor" stroke-width="3"/><path d="M16 18 C38 14, 58 14, 80 18" stroke="currentColor" stroke-width="2" opacity="0.7"/></svg>',
  medium: '<svg viewBox="0 0 96 64" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="6" y="10" width="84" height="44" rx="14" stroke="currentColor" stroke-width="3"/><path d="M14 19 C38 13, 58 13, 82 19" stroke="currentColor" stroke-width="5" stroke-linecap="round" opacity="0.7"/></svg>',
  fat: '<svg viewBox="0 0 96 64" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="6" y="10" width="84" height="44" rx="14" stroke="currentColor" stroke-width="3"/><path d="M14 21 C38 12, 58 12, 82 21" stroke="currentColor" stroke-width="10" stroke-linecap="round" opacity="0.75"/></svg>',
}

function errMsg(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Bilinmeyen hata'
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
  const isEdit = !!intake
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={isEdit ? `Fişi Düzenle (${intake.intake_no})` : 'Yeni Hayvan Girişi'}
      size="lg"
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
  const navigate = useNavigate()
  const qc = useQueryClient()
  const isEdit = !!intake

  const [mode, setMode] = useState<AnimalIntakeMode>('carcass')
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [invoiceNo, setInvoiceNo] = useState('')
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

  const suppliers = useQuery({
    queryKey: ['suppliers', 'livestock'],
    queryFn: () => apiGet<List<Supplier>>('/suppliers', { supplier_type: 'livestock', limit: '200' }),
    enabled: opened,
  })

  useEffect(() => {
    if (!opened) return
    setFormError(null)
    if (intake) {
      setMode(intake.mode)
      setSupplierId(intake.supplier_id)
      setInvoiceNo(intake.invoice_no ?? '')
      setWeighedAt(toLocalDateTimeInput(intake.weighed_at))
      setLiveWeightKg(intake.live_weight_kg ?? '')
      setCarcassWeightKg(intake.carcass_weight_kg ?? '')
      setCarcassState(intake.carcass_state ?? 'cold')
      setPriceBasis(intake.price_basis)
      setUnitPrice(intake.unit_price)
      setTransportCost(intake.transport_cost ?? '')
      setSlaughterCost(intake.slaughter_cost ?? '')
      setSex(intake.sex ?? '')
      setAgeClass(intake.age_class ?? '')
      setFatClass(intake.fat_class ?? '')
      setNote(intake.note ?? '')
    } else {
      setMode('carcass')
      setSupplierId(null)
      setInvoiceNo('')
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
  }, [opened, intake])

  // Bölüm 4.3 PATCH izinleri:
  // - draft: mode hariç tüm alanlar
  // - live + received (lotsuz): gözlemler, transport_cost, slaughter_cost, note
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

  const save = useMutation({
    mutationFn: async () => {
      if (!intake) {
        const weighedIso = localDateTimeToUtcIso(weighedAt)
        const body: CreateAnimalIntakeRequest = {
          mode,
          species: 'lamb',
          supplier_id: supplierId!,
          invoice_no: invoiceNo.trim() || null,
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
  const unitLabel = priceBasis === 'per_head' ? '€/baş' : mode === 'live' ? '€/kg canlı' : '€/kg karkas'
  const weightValid = mode === 'live' ? liveWeightKg !== '' && Number(liveWeightKg) > 0 : carcassWeightKg !== '' && Number(carcassWeightKg) > 0
  const canSubmit = !!supplierId && !!weighedAt && weightValid && unitPrice !== '' && (!isEdit || canEditObs)

  return (
    <Stack gap="sm">
      {formError && <Alert color="red">{formError}</Alert>}

      <SegmentedControl
        fullWidth
        disabled={isEdit}
        value={mode}
        onChange={(v) => setMode(v as AnimalIntakeMode)}
        data={[
          { value: 'carcass', label: INTAKE_MODE_LABEL.carcass },
          { value: 'live', label: INTAKE_MODE_LABEL.live },
        ]}
      />

      {isEdit && !canEditBase && (
        <Text size="xs" c="dimmed">
          {intake.lot_id
            ? 'Lot oluştuğu için yalnızca gözlemler ve not değiştirilebilir.'
            : 'Teslim alındığı için yalnızca maliyetler, gözlemler ve not değiştirilebilir.'}
        </Text>
      )}

      <Group grow align="flex-start">
        <Select
          label="Tedarikçi"
          placeholder="Hayvan tedarikçisi seçin"
          required
          searchable
          disabled={!canEditBase}
          data={supplierOptions}
          value={supplierId}
          onChange={setSupplierId}
          nothingFoundMessage="Hayvan (livestock) tedarikçisi yok"
        />
        <TextInput
          label="Fatura No"
          placeholder="HY-F-0105"
          maxLength={60}
          disabled={!canEditBase}
          value={invoiceNo}
          onChange={(e) => setInvoiceNo(e.currentTarget.value)}
        />
      </Group>

      <TextInput
        type="datetime-local"
        label="Tartım zamanı"
        required
        disabled={!canEditBase}
        value={weighedAt}
        onChange={(e) => setWeighedAt(e.currentTarget.value)}
      />

      {mode === 'carcass' ? (
        <>
          <Group grow align="flex-start">
            <NumberInput
              label="Karkas ağırlığı (kg)"
              required
              min={0}
              max={1000}
              decimalScale={3}
              hideControls
              disabled={!canEditBase}
              value={carcassWeightKg}
              onChange={(v) => setCarcassWeightKg(String(v))}
            />
            <div>
              <Text size="sm" fw={500} mb={4}>Karkas durumu</Text>
              <SegmentedControl
                fullWidth
                disabled={!canEditBase}
                value={carcassState}
                onChange={(v) => setCarcassState(v as CarcassState)}
                data={[
                  { value: 'cold', label: CARCASS_STATE_LABEL.cold },
                  { value: 'hot', label: CARCASS_STATE_LABEL.hot },
                ]}
              />
              {carcassState === 'hot' && (
                <Text size="xs" c="dimmed" mt={4}>Tahminde %2 soğuma firesi düşülür</Text>
              )}
            </div>
          </Group>

          <Group grow align="flex-start">
            <div>
              <Text size="sm" fw={500} mb={4}>Fiyat esası</Text>
              <SegmentedControl
                fullWidth
                disabled={!canEditBase}
                value={priceBasis}
                onChange={(v) => setPriceBasis(v as PriceBasis)}
                data={[
                  { value: 'per_kg', label: PRICE_BASIS_LABEL.per_kg },
                  { value: 'per_head', label: PRICE_BASIS_LABEL.per_head },
                ]}
              />
            </div>
            <NumberInput
              label={`Birim fiyat (${unitLabel})`}
              required
              min={0}
              decimalScale={4}
              hideControls
              disabled={!canEditBase}
              value={unitPrice}
              onChange={(v) => setUnitPrice(String(v))}
            />
          </Group>

          <NumberInput
            label="Nakliye (€, isteğe bağlı)"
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
          <NumberInput
            label="Canlı ağırlık (kg)"
            required
            min={0}
            max={1500}
            decimalScale={3}
            hideControls
            disabled={!canEditBase}
            value={liveWeightKg}
            onChange={(v) => setLiveWeightKg(String(v))}
          />

          <Group grow align="flex-start">
            <div>
              <Text size="sm" fw={500} mb={4}>Fiyat esası</Text>
              <SegmentedControl
                fullWidth
                disabled={!canEditBase}
                value={priceBasis}
                onChange={(v) => setPriceBasis(v as PriceBasis)}
                data={[
                  { value: 'per_kg', label: PRICE_BASIS_LABEL.per_kg },
                  { value: 'per_head', label: PRICE_BASIS_LABEL.per_head },
                ]}
              />
            </div>
            <NumberInput
              label={`Birim fiyat (${unitLabel})`}
              required
              min={0}
              decimalScale={4}
              hideControls
              disabled={!canEditBase}
              value={unitPrice}
              onChange={(v) => setUnitPrice(String(v))}
            />
          </Group>

          <Group grow align="flex-start">
            <NumberInput
              label="Nakliye (€, isteğe bağlı)"
              min={0}
              decimalScale={2}
              hideControls
              disabled={!canEditCosts}
              value={transportCost}
              onChange={(v) => setTransportCost(String(v))}
            />
            <NumberInput
              label="Kesimhane ücreti (€, isteğe bağlı)"
              min={0}
              decimalScale={2}
              hideControls
              disabled={!canEditCosts}
              value={slaughterCost}
              onChange={(v) => setSlaughterCost(String(v))}
            />
          </Group>
        </>
      )}

      <Divider label="Hayvana bakarak (isteğe bağlı)" labelPosition="left" my={4} />

      <div>
        <Text size="sm" fw={500} mb={4}>Cinsiyet</Text>
        <SegmentedControl
          fullWidth
          disabled={!canEditObs}
          value={sex}
          onChange={setSex}
          data={[
            { value: 'male', label: SEX_LABEL.male },
            { value: 'female', label: SEX_LABEL.female },
            { value: '', label: 'Bilmiyorum' },
          ]}
        />
      </div>

      <div>
        <Text size="sm" fw={500} mb={4}>Yaş sınıfı</Text>
        <SegmentedControl
          fullWidth
          disabled={!canEditObs}
          value={ageClass}
          onChange={setAgeClass}
          data={[
            { value: 'young', label: AGE_CLASS_LABEL.young },
            { value: 'yearling', label: AGE_CLASS_LABEL.yearling },
            { value: 'adult', label: AGE_CLASS_LABEL.adult },
            { value: '', label: 'Bilmiyorum' },
          ]}
        />
      </div>

      <div>
        <Text size="sm" fw={500} mb={4}>Yağlılık</Text>
        <SegmentedControl
          fullWidth
          disabled={!canEditObs}
          value={fatClass}
          onChange={setFatClass}
          data={[
            {
              value: 'lean',
              label: (
                <Group gap={6} justify="center" wrap="nowrap">
                  <InlineSvg svg={TEMP_FAT_SVGS.lean} width={28} height={18} />
                  <span>Az yağlı</span>
                </Group>
              ),
            },
            {
              value: 'medium',
              label: (
                <Group gap={6} justify="center" wrap="nowrap">
                  <InlineSvg svg={TEMP_FAT_SVGS.medium} width={28} height={18} />
                  <span>Orta</span>
                </Group>
              ),
            },
            {
              value: 'fat',
              label: (
                <Group gap={6} justify="center" wrap="nowrap">
                  <InlineSvg svg={TEMP_FAT_SVGS.fat} width={28} height={18} />
                  <span>Yağlı</span>
                </Group>
              ),
            },
            { value: '', label: 'Bilmiyorum' },
          ]}
        />
      </div>

      <Textarea
        label="Not"
        maxLength={500}
        minRows={2}
        disabled={!canEditObs}
        value={note}
        onChange={(e) => setNote(e.currentTarget.value)}
      />

      <Paper withBorder p="sm" radius="md">
        <Text size="sm" fw={600}>
          Toplam alış: {money(preview.totalPrice)}, toplam maliyet: {money(preview.totalCost)}
        </Text>
      </Paper>

      <Group justify="flex-end" mt="xs">
        <Button variant="default" onClick={onClose}>Vazgeç</Button>
        <Button loading={save.isPending} disabled={!canSubmit} onClick={() => save.mutate()}>
          Kaydet
        </Button>
      </Group>
    </Stack>
  )
}
