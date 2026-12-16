import { Alert, Button, Group, Loader, Table } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconPlus } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LotLink } from '../components/LotLink'
import { NewAnimalIntakeModal } from '../components/NewAnimalIntakeModal'
import { FilterChips, PageHeader, StatCard, StatGrid, countBy } from '../components/Page'
import { INTAKE_STATUS, SPECIES_LABEL, speciesText } from '../lib/animalIntake'
import {
  ApiError, apiGet, type AnimalIntake, type AnimalIntakeStatus, type AnimalSpecies, type List,
} from '../lib/api'
import { money, qty } from '../lib/format'
import { StatusText } from '../components/StatusText'

const INTAKE_LIST_LIMIT = 200

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Bilinmeyen hata'
}

export default function AnimalIntakes() {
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
  const byStatus = countBy(intakes, (a) => a.status)
  const bySpecies = countBy(intakes, (a) => a.species)
  const n = (v?: number) => (all.isLoading ? '…' : v ?? 0)

  return (
    <>
      <PageHeader
        eyebrow="Kesilmiş (karkas) alınan hayvanın tartı fişi"
        title="Hayvan Girişi"
        actions={<Button leftSection={<IconPlus size={16} />} onClick={open}>Yeni Hayvan Girişi</Button>}
      />
      <StatGrid cols={3} capped={intakes?.length === INTAKE_LIST_LIMIT}>
        <StatCard label="Toplam fiş" value={n(intakes?.length)} />
        <StatCard label="Taslak" value={n(byStatus.draft)} tone="gray" part={byStatus.draft ?? 0} of={intakes?.length} />
        <StatCard label="Teslim alındı" value={n(byStatus.received)} tone="gold" part={byStatus.received ?? 0} of={intakes?.length} />
      </StatGrid>
      <Group mb="md" gap="lg">
        <FilterChips
          value={species}
          onChange={setSpecies}
          allCount={intakes?.length}
          options={(Object.keys(SPECIES_LABEL) as AnimalSpecies[]).map((s) => ({
            value: s, label: SPECIES_LABEL[s], count: bySpecies[s] ?? 0,
          }))}
        />
        <FilterChips
          value={status}
          onChange={setStatus}
          allCount={intakes?.length}
          options={(Object.keys(INTAKE_STATUS) as AnimalIntakeStatus[])
            // "Kesildi" yalnızca canlı fişte oluşur.
            .filter((s) => s !== 'slaughtered' || byStatus.slaughtered)
            .map((s) => ({
              value: s,
              label: INTAKE_STATUS[s].label,
              count: byStatus[s] ?? 0,
              color: INTAKE_STATUS[s].color,
            }))}
        />
      </Group>
      {error && <Alert color="red">{err(error)}</Alert>}
      {isLoading && <Loader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Fiş No</Table.Th>
              <Table.Th>Tür</Table.Th>
              <Table.Th>Tartım tarihi</Table.Th>
              <Table.Th>Tedarikçi</Table.Th>
              <Table.Th ta="right">Ağırlık</Table.Th>
              <Table.Th ta="right">Toplam maliyet</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th>Lot</Table.Th>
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
                <Table.Td>{new Date(a.weighed_at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</Table.Td>
                <Table.Td>{a.supplier_name}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {a.mode === 'live'
                    ? `${qty(a.live_weight_kg)} kg canlı`
                    : `${qty(a.carcass_weight_kg)} kg karkas`}
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{money(a.total_cost)}</Table.Td>
                <Table.Td>
                  <StatusText color={INTAKE_STATUS[a.status].color}>{INTAKE_STATUS[a.status].label}</StatusText>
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
