import { Alert, Button, Group } from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LotLink } from '../components/LotLink'
import { NewAnimalIntakeModal } from '../components/NewAnimalIntakeModal'
import { FilterChips, PageHeader, countBy } from '../components/Page'
import { INTAKE_STATUS, SPECIES_LABEL, speciesText } from '../lib/animalIntake'
import {
  ApiError, apiGet, type AnimalIntake, type AnimalIntakeStatus, type AnimalSpecies, type List,
} from '../lib/api'
import { money, qty } from '../lib/format'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

const INTAKE_LIST_LIMIT = 200

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

export default function AnimalIntakes() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [status, setStatus] = useState<string | null>(null)
  const [species, setSpecies] = useState<string | null>(null)
  const [opened, { open, close }] = useDisclosure(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['animal-intakes', status, species],
    queryFn: () =>
      apiGet<List<AnimalIntake>>('/animal-intakes', {
        status: status ?? undefined,
        species: species ?? undefined,
        limit: String(INTAKE_LIST_LIMIT),
      }),
    refetchInterval: 10_000,
  })

  const all = useQuery({
    queryKey: ['animal-intakes', 'summary'],
    queryFn: () => apiGet<List<AnimalIntake>>('/animal-intakes', { limit: String(INTAKE_LIST_LIMIT) }),
    refetchInterval: 10_000,
  })

  const intakes = all.data?.items
  const forSpecies = intakes?.filter((a) => !status || a.status === status)
  const forStatus = intakes?.filter((a) => !species || a.species === species)
  const bySpecies = countBy(forSpecies, (a) => a.species)
  const byStatus = countBy(forStatus, (a) => a.status)
  const hasSlaughtered = intakes?.some((a) => a.status === 'slaughtered') ?? false

  return (
    <>
      <PageHeader
        eyebrow={t('Kesilmiş (karkas) alınan hayvanın tartı fişi')}
        title={t('Hayvan Alımı')}
        actions={<Button leftSection={<IconPlus size={16} />} onClick={open}>{t('Yeni Hayvan Alımı')}</Button>}
      />
      <Group mb="md" gap="lg">
        <FilterChips
          value={species}
          onChange={setSpecies}
          allLabel={t('Tüm türler')}
          allCount={forSpecies?.length}
          options={(Object.keys(SPECIES_LABEL) as AnimalSpecies[]).map((s) => ({
            value: s, label: t(SPECIES_LABEL[s]), count: bySpecies[s] ?? 0,
          }))}
        />
        <FilterChips
          value={status}
          onChange={setStatus}
          allLabel={t('Tüm durumlar')}
          allCount={forStatus?.length}
          options={(Object.keys(INTAKE_STATUS) as AnimalIntakeStatus[])
            // "Kesildi" yalnızca canlı fişte oluşur.
            .filter((s) => s !== 'slaughtered' || hasSlaughtered)
            .map((s) => ({
              value: s,
              label: t(INTAKE_STATUS[s].label),
              count: byStatus[s] ?? 0,
              color: INTAKE_STATUS[s].color,
            }))}
        />
      </Group>
      {error && <Alert color="red">{err(error)}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Fiş No')}</Table.Th>
              <Table.Th>{t('Tür')}</Table.Th>
              <Table.Th>{t('Tartım tarihi')}</Table.Th>
              <Table.Th>{t('Tedarikçi')}</Table.Th>
              <Table.Th ta="right">{t('Ağırlık')}</Table.Th>
              <Table.Th ta="right">{t('Toplam maliyet')}</Table.Th>
              <Table.Th>{t('Durum')}</Table.Th>
              <Table.Th>{t('Lot')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.items.map((a) => (
              <Table.Tr
                key={a.id}
                onClick={() => navigate(`/hayvan-girisi/${a.id}`)}
                style={{ cursor: 'pointer' }}
              >
                <Table.Td>{a.intake_no}</Table.Td>
                <Table.Td style={{ whiteSpace: 'nowrap' }}>{speciesText(a.species, a.carcass_kind)}</Table.Td>
                <Table.Td>{new Date(a.weighed_at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</Table.Td>
                <Table.Td>{a.supplier_name}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {a.mode === 'live'
                    ? t('{weight} kg canlı', { weight: qty(a.live_weight_kg) })
                    : t('{weight} kg karkas', { weight: qty(a.carcass_weight_kg) })}
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{money(a.total_cost)}</Table.Td>
                <Table.Td>
                  <StatusText color={INTAKE_STATUS[a.status].color}>{t(INTAKE_STATUS[a.status].label)}</StatusText>
                </Table.Td>
                <Table.Td>
                  {a.lot_no ? <LotLink lotId={a.lot_id} lotNo={a.lot_no} /> : '—'}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <NewAnimalIntakeModal opened={opened} onClose={close} />
    </>
  )
}
