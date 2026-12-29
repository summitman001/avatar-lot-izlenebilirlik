import { Alert, Button, Group, Text, TextInput } from '@mantine/core'
import { Table } from '../components/Table'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { IconPlus, IconSearch } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { NewItemModal } from '../components/NewItemModal'
import { FilterChips, PageHeader, SUMMARY_LIMIT, countBy } from '../components/Page'
import { CUT_TYPE_LABEL } from '../lib/animalIntake'
import { apiGet, type Item, type List } from '../lib/api'
import { num, unitCost } from '../lib/format'
import { useI18n } from '../lib/i18n'
import HerdLoader from '../components/HerdLoader'

export const TYPE_LABEL: Record<Item['item_type'], string> = {
  raw: 'Hammadde',
  finished: 'Mamul',
  cut_part: 'Parça',
  by_product: 'Yan ürün',
  waste: 'Fire',
}
const TYPE_COLOR: Record<Item['item_type'], string> = {
  raw: 'gold', finished: 'brand', cut_part: 'red', by_product: 'gray', waste: 'gray',
}

export default function Products() {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [type, setType] = useState<string | null>(null)
  const [debouncedQ] = useDebouncedValue(q, 300)
  const [opened, { open, close }] = useDisclosure(false)
  const [editItem, setEditItem] = useState<Item | null>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['items', debouncedQ, type],
    queryFn: () => apiGet<List<Item>>('/items', { q: debouncedQ, item_type: type ?? undefined }),
  })
  const all = useQuery({
    queryKey: ['items', 'summary'],
    queryFn: () => apiGet<List<Item>>('/items', { limit: String(SUMMARY_LIMIT) }),
  })
  const items = all.data?.items
  const byType = countBy(items, (i) => i.item_type)

  return (
    <>
      <PageHeader eyebrow="Hammadde, mamul ve parçaların ana kaydı" title="Ürünler"
        actions={<Button leftSection={<IconPlus size={16} />} onClick={open}>{t('Yeni Ürün')}</Button>} />
      <NewItemModal opened={opened} onClose={close} />
      <NewItemModal opened={editItem !== null} item={editItem ?? undefined} onClose={() => setEditItem(null)} />
      <Group justify="space-between" mb="md">
        <FilterChips value={type} onChange={setType} allCount={items?.length}
          options={(Object.keys(TYPE_LABEL) as Item['item_type'][]).map((k) => (
            { value: k, label: TYPE_LABEL[k], count: byType[k] ?? 0, color: TYPE_COLOR[k] }))} />
        <TextInput radius="xl" w={260} leftSection={<IconSearch size={16} />} placeholder={t('Kod veya ad ara')}
          value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </Group>
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Kod</Table.Th>
              <Table.Th>Ad</Table.Th>
              <Table.Th>Tür</Table.Th>
              <Table.Th>Kesim tipi</Table.Th>
              <Table.Th>Birim</Table.Th>
              <Table.Th>Lot öneki</Table.Th>
              <Table.Th ta="right">Birim ağırlık (kg)</Table.Th>
              <Table.Th ta="right">Varsayılan satış fiyatı</Table.Th>
              <Table.Th ta="right">Raf ömrü (gün)</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.items.map((it) => (
              <Table.Tr key={it.id}>
                <Table.Td>{it.code}</Table.Td>
                <Table.Td>{it.name}</Table.Td>
                <Table.Td>{t(TYPE_LABEL[it.item_type])}</Table.Td>
                <Table.Td>{it.cut_type ? t(CUT_TYPE_LABEL[it.cut_type]) : '—'}</Table.Td>
                <Table.Td>{t(it.base_uom)}</Table.Td>
                <Table.Td>{it.lot_prefix ?? '—'}{it.lot_tracked === false && <Text span size="xs" c="dimmed"> ({t('takipsiz')})</Text>}</Table.Td>
                {/* Decimal'ler string olarak gösterilir; Number'a çevrilmez. */}
                <Table.Td ta="right">{num(it.unit_weight_kg)}</Table.Td>
                <Table.Td ta="right">{unitCost(it.default_sale_price)}</Table.Td>
                <Table.Td ta="right">{it.shelf_life_days ?? '—'}</Table.Td>
                <Table.Td>
                  <Text span size="sm" fw={600} c={it.is_active ? 'green' : 'dimmed'}>
                    {it.is_active ? t('Aktif') : t('Pasif')}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">
                  <Button size="xs" variant="subtle" onClick={() => setEditItem(it)}>{t('Düzenle')}</Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </>
  )
}
