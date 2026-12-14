import { Alert, Button, Modal, Select, Stack, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { CUT_TYPE_OPTIONS } from '../lib/animalIntake'
import { ApiError, apiPost, apiSend, type CutType, type Item } from '../lib/api'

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

// Yeni ürün her formdan açılabilir; Products sayfasından mevcut ürünün kesim tipi de düzenlenir.
// Hammadde kategorisi dış üretim maliyetinde kullanıldığı için hammaddede sorulur.
export function NewItemModal({ opened, onClose, onCreated, initialName, item }: {
  opened: boolean
  onClose: () => void
  onCreated?: (item: Item) => void
  initialName?: string
  item?: Item
}) {
  return (
    <Modal opened={opened} onClose={onClose} title={item ? 'Ürünü Düzenle' : 'Yeni Ürün'}>
      <ItemForm opened={opened} item={item} initialName={initialName} onSaved={(it) => { onCreated?.(it); onClose() }} />
    </Modal>
  )
}

function ItemForm({ opened, item, initialName, onSaved }: {
  opened: boolean
  item?: Item
  initialName?: string
  onSaved: (item: Item) => void
}) {
  const qc = useQueryClient()
  const [code, setCode] = useState(item?.code ?? '')
  const [name, setName] = useState(item?.name ?? initialName ?? '')
  const [itemType, setItemType] = useState<Item['item_type']>(item?.item_type ?? 'raw')
  const [cutType, setCutType] = useState<CutType | null>(item?.cut_type ?? null)
  const [baseUom, setBaseUom] = useState<Item['base_uom']>(item?.base_uom ?? 'kg')
  const [category, setCategory] = useState<string | null>(item ? item.material_category ?? null : 'meat')

  useEffect(() => {
    if (!opened) return
    setCode(item?.code ?? '')
    setName(item?.name ?? initialName ?? '')
    setItemType(item?.item_type ?? 'raw')
    setCutType(item?.cut_type ?? null)
    setBaseUom(item?.base_uom ?? 'kg')
    setCategory(item ? item.material_category ?? null : 'meat')
  }, [opened, item, initialName])

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        code,
        name,
        item_type: itemType,
        cut_type: cutType,
        base_uom: baseUom,
        material_category: itemType === 'raw' ? category : null,
        unit_weight_kg: item?.unit_weight_kg ?? null,
        default_sale_price: item?.default_sale_price ?? null,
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
    <Stack>
      {save.error && <Alert color="red">{save.error instanceof ApiError ? save.error.message : 'Bilinmeyen hata'}</Alert>}
      <TextInput label="Kod" description="Benzersiz kısa kod, ör. KUZU-BUTUN" required value={code} onChange={(e) => setCode(e.currentTarget.value)} />
      <TextInput label="Ad" required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <Select label="Tür" allowDeselect={false} data={TYPE_OPTIONS} value={itemType} onChange={(v) => v && setItemType(v as Item['item_type'])} />
      <Select
        label="Kesim tipi"
        description="Stok simgesi ve kasap şeması bölgesi (isteğe bağlı)"
        placeholder="Seçilmedi"
        clearable
        data={CUT_TYPE_OPTIONS}
        value={cutType}
        onChange={(v) => setCutType((v as CutType | null) ?? null)}
      />
      <Select label="Birim" description="Alış ve stok miktarları bu birimle girilir" allowDeselect={false}
        data={[{ value: 'kg', label: 'kg' }, { value: 'adet', label: 'adet' }]} value={baseUom}
        onChange={(v) => v && setBaseUom(v as Item['base_uom'])} />
      {itemType === 'raw' && (
        <Select label="Hammadde kategorisi" allowDeselect={false} data={CATEGORY_OPTIONS} value={category} onChange={(v) => v && setCategory(v)} />
      )}
      <Button disabled={!code.trim() || !name.trim()} loading={save.isPending} onClick={() => save.mutate()}>
        {item ? 'Kaydet' : 'Oluştur'}
      </Button>
    </Stack>
  )
}
