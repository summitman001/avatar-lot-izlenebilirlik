import {
  ActionIcon, Alert, Anchor, Button, Checkbox, Modal, NumberInput, Select, SimpleGrid, Stack, Text, TextInput,
} from '@mantine/core'
import { Table } from '../components/Table'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader, SUMMARY_LIMIT } from '../components/Page'
import { apiGet, apiPost, apiPut, type CuttingRecipe, type Item, type List } from '../lib/api'
import { pct } from '../lib/format'
import { ANIMAL_TYPE_OPTIONS, animalTypeLabel } from '../lib/messages'
import { ModalFoot, RequiredLabel, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { useI18n } from '../lib/i18n'

export default function CuttingRecipes() {
  const { t } = useI18n()
  const { data, isLoading, error } = useQuery({
    queryKey: ['cutting-recipes'],
    queryFn: () => apiGet<List<CuttingRecipe>>('/cutting-recipes'),
  })
  const [editing, setEditing] = useState<CuttingRecipe | 'new' | null>(null)

  return (
    <>
      <PageHeader eyebrow={<><Anchor component={Link} to="/parcalama" size="sm">{t('Parçalama')}</Anchor> · {t('Hangi hayvandan hangi parçanın ne oranda çıkacağı')}</>}
        title="Parçalama Reçeteleri"
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>{t('Yeni Reçete')}</Button>} />
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Kod</Table.Th>
              <Table.Th>Ad</Table.Th>
              <Table.Th>Hayvan türü</Table.Th>
              <Table.Th ta="right">Parça sayısı</Table.Th>
              <Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.items.map((r) => (
              <Table.Tr key={r.id} onClick={() => setEditing(r)} style={{ cursor: 'pointer' }}>
                <Table.Td>{r.code}</Table.Td>
                <Table.Td>{r.name}</Table.Td>
                <Table.Td>{animalTypeLabel(r.animal_type)}</Table.Td>
                <Table.Td ta="right">{r.lines.length}</Table.Td>
                <Table.Td ta="right"><Button size="xs" variant="subtle">{t('Düzenle')}</Button></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <Modal opened={editing !== null} onClose={() => setEditing(null)} size={1040}
        title={editing === 'new' ? t('Yeni Reçete') : t('Reçeteyi Düzenle — {code}', { code: editing?.code ?? '' })}>
        {editing && <RecipeForm recipe={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </Modal>
    </>
  )
}

interface LineForm {
  key: number
  partItemId: string | null
  /** beklenen oran yüzde olarak (%5 = 5); API'ye 4 ondalıklı oran olarak gider (0.0500) */
  pct: number | ''
  price: number | ''
  byProduct: boolean
  waste: boolean
}

let nextKey = 1
const emptyLine = (): LineForm => ({ key: nextKey++, partItemId: null, pct: '', price: '', byProduct: false, waste: false })
const PART_TYPES: Item['item_type'][] = ['cut_part', 'by_product', 'waste']

function RecipeForm({ recipe, onClose }: { recipe?: CuttingRecipe; onClose: () => void }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [code, setCode] = useState(recipe?.code ?? '')
  const [name, setName] = useState(recipe?.name ?? '')
  const [animalType, setAnimalType] = useState<string | null>(recipe?.animal_type ?? null)
  const [lines, setLines] = useState<LineForm[]>(() => recipe?.lines.map((l) => ({
    key: nextKey++, partItemId: l.part_item_id, pct: Number(l.expected_ratio) * 100,
    price: Number(l.reference_sale_price), byProduct: l.is_by_product, waste: l.is_waste,
  })) ?? [emptyLine()])

  const items = useQuery({
    queryKey: ['items', 'summary'],
    queryFn: () => apiGet<List<Item>>('/items', { limit: String(SUMMARY_LIMIT) }),
  })
  const used = new Set(lines.map((l) => l.partItemId))
  const itemOptions = (items.data?.items ?? [])
    .filter((i) => (i.is_active && PART_TYPES.includes(i.item_type)) || used.has(i.id))
    .map((i) => ({ value: i.id, label: `${i.name} (${i.code})` }))
  const translatedAnimalTypes = ANIMAL_TYPE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))
  const typeOptions = animalType && !ANIMAL_TYPE_OPTIONS.some((o) => o.value === animalType)
    ? [...translatedAnimalTypes, { value: animalType, label: animalType }] : translatedAnimalTypes

  const update = (key: number, patch: Partial<LineForm>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  // Parça seçilince türü ve varsayılan satış fiyatı satıra önerilir (fiyat boşsa).
  const pickPart = (l: LineForm, id: string | null) => {
    const it = items.data?.items.find((i) => i.id === id)
    update(l.key, {
      partItemId: id,
      waste: it ? it.item_type === 'waste' : l.waste,
      byProduct: it ? it.item_type === 'by_product' : l.byProduct,
      price: l.price === '' && it?.default_sale_price != null ? Number(it.default_sale_price) : l.price,
    })
  }

  // Sunucu kuralı: oranlar toplamı 1,0000 ± 0,0005 (yüzde olarak 100 ± 0,05).
  const totalPct = lines.reduce((s, l) => s + (l.pct === '' ? 0 : l.pct), 0)
  const totalOk = Math.abs(totalPct - 100) <= 0.05 + 1e-9
  const ids = lines.map((l) => l.partItemId).filter(Boolean)
  const duplicate = new Set(ids).size !== ids.length
  const linesOk = lines.length > 0 && lines.every((l) => l.partItemId && l.pct !== '' && l.pct > 0)
  const canSave = !!code.trim() && !!name.trim() && !!animalType && linesOk && totalOk && !duplicate

  const save = useMutation({
    mutationFn: () => {
      const body = {
        code: code.trim(),
        name: name.trim(),
        animal_type: animalType,
        lines: lines.map((l) => ({
          part_item_id: l.partItemId,
          expected_ratio: (Number(l.pct) / 100).toFixed(4),
          reference_sale_price: Number(l.price || 0).toFixed(4),
          is_by_product: l.byProduct,
          is_waste: l.waste,
        })),
      }
      return recipe ? apiPut<CuttingRecipe>(`/cutting-recipes/${recipe.id}`, body) : apiPost<CuttingRecipe>('/cutting-recipes', body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cutting-recipes'] })
      onClose()
    },
  })

  return (
    <Stack gap="sm">
      {save.error && <Alert color="red">{save.error.message}</Alert>}
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="sm">
        <TextInput {...required('Kod', !!code.trim())} placeholder="REC-TOSUN-KEMIKSIZ" value={code} onChange={(e) => setCode(e.currentTarget.value)} />
        <TextInput {...required('Ad', !!name.trim())} value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <Select {...required('Hayvan türü', !!animalType)} allowDeselect={false} data={typeOptions} value={animalType} onChange={setAnimalType} />
      </SimpleGrid>
      <Text size="sm" fw={500}><RequiredLabel label="Parçalar" filled={linesOk && totalOk && !duplicate} /></Text>
      <Table.ScrollContainer minWidth={860} type="native">
        <Table filterable={false}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Parça</Table.Th>
              <Table.Th ta="right">Beklenen oran</Table.Th>
              <Table.Th ta="right">Referans satış fiyatı</Table.Th>
              <Table.Th>Yan ürün</Table.Th>
              <Table.Th>Fire</Table.Th>
              <Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {lines.map((l) => (
              <Table.Tr key={l.key}>
                <Table.Td>
                  <Select placeholder={t('Parça seçin')} searchable data={itemOptions} value={l.partItemId} onChange={(v) => pickPart(l, v)} w={300}
                    error={l.partItemId && ids.filter((x) => x === l.partItemId).length > 1 ? t('Aynı parça iki kez') : undefined} />
                </Table.Td>
                <Table.Td>
                  <NumberInput min={0} max={100} decimalScale={2} hideControls w={110} ml="auto" value={l.pct}
                    onChange={(v) => update(l.key, { pct: v === '' ? '' : Number(v) })}
                    leftSection={<Text size="sm" c="dimmed">%</Text>} />
                </Table.Td>
                <Table.Td>
                  <NumberInput min={0} decimalScale={4} hideControls w={150} ml="auto" value={l.price} placeholder="0"
                    onChange={(v) => update(l.key, { price: v === '' ? '' : Number(v) })}
                    rightSection={<Text size="xs" c="dimmed">€/kg</Text>} rightSectionWidth={44} rightSectionPointerEvents="none" />
                </Table.Td>
                <Table.Td>
                  <Checkbox aria-label={t('Yan ürün')} checked={l.byProduct}
                    onChange={(e) => update(l.key, { byProduct: e.currentTarget.checked, waste: e.currentTarget.checked ? false : l.waste })} />
                </Table.Td>
                <Table.Td>
                  <Checkbox aria-label={t('Fire')} checked={l.waste}
                    onChange={(e) => update(l.key, { waste: e.currentTarget.checked, byProduct: e.currentTarget.checked ? false : l.byProduct })} />
                </Table.Td>
                <Table.Td>
                  <ActionIcon color="red" variant="subtle" aria-label={t('Satırı sil')} disabled={lines.length === 1}
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                    <IconTrash size={16} />
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Button size="compact-sm" variant="subtle" style={{ alignSelf: 'flex-start' }} leftSection={<IconPlus size={14} />} onClick={() => setLines((ls) => [...ls, emptyLine()])}>
        {t('Parça ekle')}
      </Button>
      <Text size="xs" c="dimmed">
        {t('Fire satırı stoğa girmez ve maliyet almaz. Yan ürün, satış değeri kadar maliyet alır; kalan maliyet ana parçalara dağıtılır.')}
      </Text>
      <ModalFoot summary={(
        <Text span inherit c={totalOk ? undefined : 'red'}>
          {t('Oranlar toplamı: {pct}', { pct: pct(totalPct.toFixed(2)) })}{totalOk ? '' : ` ${t('(%100 olmalı)')}`}
        </Text>
      )}>
        <Button onClick={onClose}>{t('Vazgeç')}</Button>
        <Button variant="filled" loading={save.isPending} disabled={!canSave} onClick={() => save.mutate()}>{recipe ? t('Kaydet') : t('Oluştur')}</Button>
      </ModalFoot>
    </Stack>
  )
}
