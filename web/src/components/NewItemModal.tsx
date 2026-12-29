import { Alert, Button, Modal, NumberInput, Select, Stack, Switch, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { CUT_TYPE_OPTIONS } from '../lib/animalIntake'
import { ApiError, apiPost, apiSend, type CutType, type Item } from '../lib/api'
import { useI18n } from '../lib/i18n'
import { FieldRow, ModalFoot, required } from './FormModal'

const TYPE_OPTIONS: { value: Item['item_type']; label: string }[] = [
  { value: 'raw', label: 'Hammadde' },
  { value: 'finished', label: 'Mamul' },
  { value: 'cut_part', label: 'Parça' },
  { value: 'by_product', label: 'Yan ürün' },
  { value: 'waste', label: 'Fire' },
]
const CATEGORY_OPTIONS = [
  { value: 'meat', label: 'Et' },
  { value: 'spice', label: 'Baharat' },
  { value: 'casing', label: 'Bağırsak' },
  { value: 'other', label: 'Diğer' },
]

// Yeni ürün her formdan açılabilir; Products sayfasından mevcut ürünün kesim tipi ve satış fiyatı da düzenlenir.
// Hammadde kategorisi dış üretime sevk edilebilmek için gerekir; hammadde, parça ve yan üründe sorulur (Faz 3).
const HAS_CATEGORY: Item['item_type'][] = ['raw', 'cut_part', 'by_product']
export function NewItemModal({ opened, onClose, onCreated, initialName, item }: {
  opened: boolean
  onClose: () => void
  onCreated?: (item: Item) => void
  initialName?: string
  item?: Item
}) {
  const { t } = useI18n()
  return (
    <Modal opened={opened} onClose={onClose} title={item ? t('Ürünü Düzenle') : t('Yeni Ürün')} size={860}>
      <ItemForm opened={opened} item={item} initialName={initialName} onClose={onClose} onSaved={(it) => { onCreated?.(it); onClose() }} />
    </Modal>
  )
}

function ItemForm({ opened, item, initialName, onClose, onSaved }: {
  opened: boolean
  onClose: () => void
  item?: Item
  initialName?: string
  onSaved: (item: Item) => void
}) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [code, setCode] = useState(item?.code ?? '')
  const [name, setName] = useState(item?.name ?? initialName ?? '')
  const [itemType, setItemType] = useState<Item['item_type']>(item?.item_type ?? 'raw')
  const [cutType, setCutType] = useState<CutType | null>(item?.cut_type ?? null)
  const [baseUom, setBaseUom] = useState<Item['base_uom']>(item?.base_uom ?? 'kg')
  const [category, setCategory] = useState<string | null>(item ? item.material_category ?? null : 'meat')
  const [salePrice, setSalePrice] = useState<string | number>(item?.default_sale_price ?? '')
  const [lotPrefix, setLotPrefix] = useState(item?.lot_prefix ?? '')
  const [lotTracked, setLotTracked] = useState(item?.lot_tracked ?? true)

  useEffect(() => {
    if (!opened) return
    setCode(item?.code ?? '')
    setName(item?.name ?? initialName ?? '')
    setItemType(item?.item_type ?? 'raw')
    setCutType(item?.cut_type ?? null)
    setBaseUom(item?.base_uom ?? 'kg')
    setCategory(item ? item.material_category ?? null : 'meat')
    setSalePrice(item?.default_sale_price ?? '')
    setLotPrefix(item?.lot_prefix ?? '')
    setLotTracked(item?.lot_tracked ?? true)
  }, [opened, item, initialName])

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        code,
        name,
        item_type: itemType,
        cut_type: cutType,
        base_uom: baseUom,
        material_category: HAS_CATEGORY.includes(itemType) ? category : null,
        lot_prefix: lotPrefix.trim() || null,
        lot_tracked: lotTracked,
        unit_weight_kg: item?.unit_weight_kg ?? null,
        default_sale_price: salePrice === '' ? null : Number(salePrice).toFixed(4),
        shelf_life_days: item?.shelf_life_days ?? null,
        is_active: item?.is_active ?? true,
      }
      return item
        ? apiSend<Item>('PUT', `/items/${item.id}`, payload)
        : apiPost<Item>('/items', payload)
    },
    onSuccess: (it) => {
      qc.invalidateQueries({ queryKey: ['items'] })
      onSaved(it)
    },
  })

  return (
    <Stack gap="sm">
      {save.error && <Alert color="red">{save.error instanceof ApiError ? save.error.message : t('Bilinmeyen hata')}</Alert>}
      <div className="modal-grid">
        <div className="modal-col">
          <TextInput {...required('Kod', !!code.trim())} placeholder={t('Benzersiz kısa kod, ör. KUZU-BUTUN')} value={code} onChange={(e) => setCode(e.currentTarget.value)} />
          <TextInput {...required('Ad', !!name.trim())} value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <FieldRow>
            <Select label={t('Tür')} allowDeselect={false} data={TYPE_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} value={itemType} onChange={(v) => v && setItemType(v as Item['item_type'])} />
            <Select label={t('Birim (alış ve stok)')} allowDeselect={false}
              data={[{ value: 'kg', label: 'kg' }, { value: 'adet', label: t('adet') }]} value={baseUom}
              onChange={(v) => v && setBaseUom(v as Item['base_uom'])} />
          </FieldRow>
          {itemType !== 'waste' && (
            <NumberInput label={t('Satış fiyatı (isteğe bağlı)')} placeholder={t('Satışta ve alım tahmininde kullanılır')}
              min={0} allowNegative={false} decimalScale={4} hideControls value={salePrice} onChange={setSalePrice}
              rightSection={<Text size="xs" c="dimmed">€/{t(baseUom)}</Text>} rightSectionWidth={52} rightSectionPointerEvents="none" />
          )}
        </div>
        <div className="modal-col modal-side">
          <Text size="xs" fw={600} tt="uppercase" c="dimmed">{t('Stok ve tahmin (isteğe bağlı)')}</Text>
          <Select label={t('Kesim tipi (simge ve tahmin grubu)')} placeholder={t('Seçilmedi')} clearable data={CUT_TYPE_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))}
            value={cutType} onChange={(v) => setCutType((v as CutType | null) ?? null)} />
          {HAS_CATEGORY.includes(itemType) && (
            <Select label={t('Hammadde kategorisi')} placeholder={t('Yok: dış üretime gönderilemez')} clearable
              data={CATEGORY_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} value={category} onChange={setCategory} />
          )}
          <TextInput label={t('Lot öneki')} placeholder={t('Boşsa kodun ilk parçası (ör. LAMM)')} maxLength={20}
            value={lotPrefix} onChange={(e) => setLotPrefix(e.currentTarget.value.toUpperCase())} />
          <Switch mt={4} label={t('Lot takipli (mal kabulde lot no önerilir)')}
            checked={lotTracked} onChange={(e) => setLotTracked(e.currentTarget.checked)} />
        </div>
      </div>
      <ModalFoot>
        <Button onClick={onClose}>{t('Vazgeç')}</Button>
        <Button variant="filled" disabled={!code.trim() || !name.trim()} loading={save.isPending} onClick={() => save.mutate()}>
          {item ? t('Kaydet') : t('Oluştur')}
        </Button>
      </ModalFoot>
    </Stack>
  )
}
