import { Autocomplete, Group, Text, type AutocompleteProps } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconSearch } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { apiGet, type List, type Lot } from '../lib/api'
import { qty } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { LotStatusBadge } from './LotStatus'


// Lot arama: kutuya tıklayınca en yeni lotlar önerilir, yazdıkça lot no, ürün kodu ve adına göre
// daralır. Tam numarayı bilmek gerekmez.
export function LotSearch({ status, initialQuery = '', onSelect, ...rest }: {
  status?: Lot['status']
  initialQuery?: string
  onSelect: (lot: Lot) => void
} & Pick<AutocompleteProps, 'size' | 'radius' | 'mb' | 'label' | 'required' | 'withAsterisk'>) {
  const { t } = useI18n()
  const [q, setQ] = useState(initialQuery)
  const [debouncedQ] = useDebouncedValue(q, 250)
  const { data, isFetched } = useQuery({
    queryKey: ['lot-suggest', debouncedQ, status],
    queryFn: () => apiGet<List<Lot>>('/lots', { q: debouncedQ, status, limit: '20' }),
  })
  const lots = data?.items ?? []
  const byNo = new Map(lots.map((l) => [l.lot_no, l]))

  return (
    <>
      <Autocomplete
        {...rest}
        leftSection={<IconSearch size={16} />}
        placeholder={t('Lot no veya ürün adı yazın ya da listeden seçin')}
        value={q}
        onChange={setQ}
        data={lots.map((l) => l.lot_no)}
        filter={({ options }) => options} // süzmeyi sunucu yapar
        maxDropdownHeight={340}
        onOptionSubmit={(no) => {
          const lot = byNo.get(no)
          if (lot) onSelect(lot)
        }}
        renderOption={({ option }) => {
          const lot = byNo.get(option.value)
          return (
            <Group justify="space-between" wrap="nowrap" w="100%">
              <div>
                <Text size="sm" fw={500}>{option.value}</Text>
                {lot && <Text size="xs" c="dimmed">{lot.item_name} · {qty(lot.qty_on_hand ?? '0', lot.uom)}</Text>}
              </div>
              {lot && <LotStatusBadge status={lot.status} size="sm" />}
            </Group>
          )
        }}
      />
      {isFetched && lots.length === 0 && debouncedQ && <Text c="dimmed" size="sm" mt={4}>{t('Bu aramayla eşleşen lot yok')}</Text>}
    </>
  )
}
