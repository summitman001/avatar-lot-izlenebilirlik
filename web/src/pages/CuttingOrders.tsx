import { ActionIcon, Alert, Button, Group, Modal, NumberInput, Select, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FilterChips, PageHeader, SUMMARY_LIMIT, countBy } from '../components/Page'
import { LotLink } from '../components/LotLink'
import {
  ApiError, apiGet, apiPost, type AppSettings, type CuttingAllocationMethod, type CuttingOrder, type CuttingRecipe,
  type List, type Lot,
} from '../lib/api'
import { sumKg } from '../lib/cutting'
import { qty } from '../lib/format'
import { ALLOCATION_METHOD_LABEL } from '../lib/messages'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import { FieldRow, ModalFoot, RequiredLabel, required } from '../components/FormModal'
import ChopScreen, { withChop } from '../components/ChopScreen'
import { t, useI18n } from '../lib/i18n'

const STATUS: Record<CuttingOrder['status'], { label: string; color: string }> = {
  draft: { label: 'Taslak', color: 'gray' },
  closed: { label: 'Kapandı', color: 'brand' },
}

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

export default function CuttingOrders() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { data, isLoading, error } = useQuery({
    queryKey: ['cutting-orders'],
    queryFn: () => apiGet<List<CuttingOrder>>('/cutting-orders', { limit: String(SUMMARY_LIMIT) }),
    refetchInterval: 10_000,
  })
  const [opened, { open, close }] = useDisclosure(false)
  const [status, setStatus] = useState<string | null>(null)
  const byStatus = countBy(data?.items, (o) => o.status)
  const rows = data?.items.filter((o) => !status || o.status === status) ?? []

  return (
    <>
      <PageHeader eyebrow="Karkası parçalara ayır, maliyeti parçalara dağıt" title="Parçalama"
        actions={<>
          <Button component={Link} to="/parcalama/receteler">{t('Reçeteler')}</Button>
          <Button leftSection={<IconPlus size={16} />} onClick={open}>{t('Yeni Parçalama Emri')}</Button>
        </>} />
      <Group mb="md">
        <FilterChips value={status} onChange={setStatus} allCount={data?.items.length}
          options={(Object.keys(STATUS) as CuttingOrder['status'][]).map((s) => (
            { value: s, label: STATUS[s].label, count: byStatus[s] ?? 0, color: STATUS[s].color }))} />
      </Group>
      {error && <Alert color="red">{err(error)}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Emir No</Table.Th>
              <Table.Th>Giriş Lotu</Table.Th>
              <Table.Th>Hayvan</Table.Th>
              <Table.Th ta="right">Giriş (kg)</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th>Dağıtım Yöntemi</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((o) => (
              <Table.Tr key={o.id} onClick={() => navigate(`/parcalama/${o.id}`)} style={{ cursor: 'pointer' }}>
                <Table.Td>{o.order_no}</Table.Td>
                <Table.Td><LotLink lotId={o.input_lot_id} lotNo={o.input_lot_no} />{(o.inputs?.length ?? 0) > 1 && <Text span c="dimmed"> {t('+{count} lot', { count: o.inputs!.length - 1 })}</Text>}</Table.Td>
                <Table.Td>{o.input_item_name}</Table.Td>
                <Table.Td ta="right">{qty(o.input_weight_kg)}</Table.Td>
                <Table.Td>
                  <StatusText color={STATUS[o.status].color}>{STATUS[o.status].label}</StatusText>
                  {o.status === 'draft' && !o.closable && (
                    <div><StatusText color="gold" size="xs">denge tutmuyor</StatusText></div>
                  )}
                </Table.Td>
                <Table.Td>{t(ALLOCATION_METHOD_LABEL[o.allocation_method])}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <NewOrderModal opened={opened} onClose={close} />
    </>
  )
}

interface InputRow { key: number; lotId: string | null; weight: number | '' }
let nextKey = 1
const emptyInput = (): InputRow => ({ key: nextKey++, lotId: null, weight: '' })

function NewOrderModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [recipeId, setRecipeId] = useState<string | null>(null)
  const [inputs, setInputs] = useState<InputRow[]>(() => [emptyInput()])
  const [orderNo, setOrderNo] = useState('')
  // Seçilmezse Ayarlar'daki varsayılan yöntem gelir.
  const [pickedMethod, setPickedMethod] = useState<CuttingAllocationMethod | null>(null)
  const [costBasis, setCostBasis] = useState<string | null>(null)
  const [resolutionNote, setResolutionNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const recipes = useQuery({ queryKey: ['cutting-recipes'], queryFn: () => apiGet<List<CuttingRecipe>>('/cutting-recipes') })
  const lots = useQuery({
    queryKey: ['lots', 'active', SUMMARY_LIMIT],
    queryFn: () => apiGet<List<Lot>>('/lots', { status: 'active', limit: String(SUMMARY_LIMIT) }),
  })
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiGet<AppSettings>('/settings') })
  const allocationMethod = pickedMethod ?? settings.data?.cutting_default_allocation_method ?? 'value'
  const updateInput = (key: number, patch: Partial<InputRow>) =>
    setInputs((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const inputsValid = inputs.every((r) => r.lotId && r.weight !== '' && r.weight > 0)
  const totalKg = sumKg(inputs.map((r) => (r.weight === '' ? 0 : r.weight)))

  const create = useMutation({
    meta: { quiet: true }, // kendi sahnesi var (ChopScreen)
    mutationFn: () => withChop(apiPost<CuttingOrder>('/cutting-orders', {
      order_no: orderNo || undefined,
      recipe_id: recipeId,
      inputs: inputs.map((r) => ({ lot_id: r.lotId, input_weight_kg: String(r.weight) })),
      allocation_method: allocationMethod,
      cut_at: new Date().toISOString(),
      cost_basis: costBasis || undefined,
      resolution_note: resolutionNote || undefined,
    })),
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: ['cutting-orders'] })
      onClose()
      navigate(`/parcalama/${order.id}`, { state: { noHerd: true } }) // sahnenin ardından sürü de çıkmasın
    },
    onError: (e) => setFormError(err(e)),
  })

  const lotOptions = (lots.data?.items ?? []).map((l) => ({
    value: l.id, label: t('{lotNo} — {name} ({qty} mevcut)', { lotNo: l.lot_no, name: l.item_name, qty: qty(l.qty_on_hand ?? '0', 'kg') }),
  }))

  return (
    <>
      {create.isPending && <ChopScreen />}
      <Modal opened={opened} onClose={onClose} title={t('Yeni Parçalama Emri')} size={1040}>
        <Stack gap="sm">
          {formError && <Alert color="red">{formError}</Alert>}
          <div className="modal-grid">
            <div className="modal-col">
              <Select
                {...required('Reçete', !!recipeId)}
                placeholder={t('Parçalama reçetesi seçin')}
                data={recipes.data?.items.map((r) => ({ value: r.id, label: `${r.name} (${r.code})` })) ?? []}
                value={recipeId}
                onChange={setRecipeId}
              />
              <div>
                <Text size="sm" fw={500} mb={4}><RequiredLabel label="Giriş lotları" filled={inputsValid} /></Text>
                <Stack gap="xs">
                  {inputs.map((r, i) => (
                    <Group key={r.key} gap="xs" wrap="nowrap" align="flex-start">
                      <Select
                        flex={1}
                        aria-label={t('{n}. giriş lotu', { n: i + 1 })}
                        placeholder={t('Aktif lot seçin')}
                        data={lotOptions.filter((o) => o.value === r.lotId || !inputs.some((x) => x.lotId === o.value))}
                        value={r.lotId}
                        onChange={(v) => updateInput(r.key, { lotId: v })}
                        searchable
                      />
                      <NumberInput w={130} aria-label={t('{n}. lotun ağırlığı (kg)', { n: i + 1 })} placeholder={t('Ağırlık')} min={0} decimalScale={3} hideControls
                        value={r.weight} onChange={(v) => updateInput(r.key, { weight: v === '' ? '' : Number(v) })}
                        rightSection={<Text size="xs" c="dimmed">kg</Text>} rightSectionPointerEvents="none" />
                      <ActionIcon mt={4} color="red" variant="subtle" aria-label={t('Lotu çıkar')} disabled={inputs.length === 1}
                        onClick={() => setInputs((rs) => rs.filter((x) => x.key !== r.key))}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Group>
                  ))}
                </Stack>
                <Button mt={4} size="compact-sm" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => setInputs((rs) => [...rs, emptyInput()])}>
                  {t('Lot ekle (maliyet ağırlığa göre paylaştırılır)')}
                </Button>
              </div>
              <FieldRow>
                <TextInput label={t('Emir No')} placeholder={t('Boşsa otomatik (CUT-YYYY-NNN)')} value={orderNo} onChange={(e) => setOrderNo(e.currentTarget.value)} />
                <Select
                  label={t('Dağıtım yöntemi')}
                  allowDeselect={false}
                  data={(Object.keys(ALLOCATION_METHOD_LABEL) as CuttingAllocationMethod[]).map((m) => ({ value: m, label: t(ALLOCATION_METHOD_LABEL[m]) }))}
                  value={allocationMethod}
                  onChange={(v) => setPickedMethod(v as CuttingAllocationMethod)}
                />
              </FieldRow>
            </div>
            <div className="modal-col modal-side">
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">{t('Tutar uyuşmazlığı varsa')}</Text>
              <Text size="xs" c="dimmed">
                {t('Giriş lotunun alış belgesinde hesaplanan ile beyan edilen tutar farklıysa ikisini de doldurun, yoksa emir kapatılamaz.')}
              </Text>
              <Select
                label={t('Maliyet esası')}
                placeholder={t('Belirtilmedi')}
                clearable
                data={[{ value: 'computed', label: t('Hesaplanan (kg × birim fiyat)') }, { value: 'declared', label: t('Beyan edilen (belge toplamı)') }]}
                value={costBasis}
                onChange={setCostBasis}
              />
              <Textarea label={t('Not')} value={resolutionNote} onChange={(e) => setResolutionNote(e.currentTarget.value)} minRows={2} autosize maxRows={3} />
            </div>
          </div>
          <ModalFoot summary={t('Toplam giriş: {qty}', { qty: qty(totalKg.toFixed(3), 'kg') })}>
            <Button onClick={onClose}>{t('Vazgeç')}</Button>
            <Button variant="filled"
              loading={create.isPending}
              disabled={!recipeId || !inputsValid}
              onClick={() => create.mutate()}
            >
              {t('Oluştur')}
            </Button>
          </ModalFoot>
        </Stack>
      </Modal>
    </>
  )
}
