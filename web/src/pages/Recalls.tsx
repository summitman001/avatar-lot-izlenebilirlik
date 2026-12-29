import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core'
import { Table } from '../components/Table'
import { useDisclosure } from '@mantine/hooks'
import { IconArrowBackUp } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LotSearch } from '../components/LotSearch'
import { LotLink } from '../components/LotLink'
import { FilterChips, PageHeader, SUMMARY_LIMIT, countBy } from '../components/Page'
import { ApiError, apiGet, apiPost, type List, type Lot, type Recall, type TraceForwardResponse } from '../lib/api'
import { StatusText } from '../components/StatusText'
import { ModalFoot, RequiredLabel, required } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

const STATUS_COLOR: Record<Recall['status'], string> = { open: 'red', closed: 'gray' }
const STATUS_LABEL: Record<Recall['status'], string> = { open: 'Açık', closed: 'Kapalı' }

export default function Recalls() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [opened, { open, close }] = useDisclosure(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['recalls'],
    queryFn: () => apiGet<List<Recall>>('/recalls', { limit: String(SUMMARY_LIMIT) }),
  })
  const [status, setStatus] = useState<string | null>(null)
  const byStatus = countBy(data?.items, (r) => r.status)
  const rows = data?.items.filter((r) => !status || r.status === status) ?? []

  return (
    <>
      <PageHeader eyebrow={t('Bir lottan etkilenen tüm lotlar ve müşteriler, iletişim takibiyle')} title={t('Geri Çağırma')}
        actions={<Button color="red" leftSection={<IconArrowBackUp size={16} />} onClick={open}>{t('Yeni Geri Çağırma')}</Button>} />
      <Group mb="md">
        <FilterChips value={status} onChange={setStatus} allCount={data?.items.length}
          options={(['open', 'closed'] as const).map((s) => ({ value: s, label: t(STATUS_LABEL[s]), count: byStatus[s] ?? 0, color: STATUS_COLOR[s] }))} />
      </Group>
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Geri Çağırma No')}</Table.Th><Table.Th>{t('Kök Lot')}</Table.Th><Table.Th>{t('Sebep')}</Table.Th>
              <Table.Th>{t('Durum')}</Table.Th><Table.Th ta="right">{t('Etkilenen Lot')}</Table.Th><Table.Th ta="right">{t('Bekleyen Müşteri')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/geri-cagirma/${r.id}`)}>
                <Table.Td>{r.recall_no}</Table.Td>
                <Table.Td><LotLink lotId={r.root_lot_id} lotNo={r.root_lot_no} /></Table.Td>
                <Table.Td>{r.reason}</Table.Td>
                <Table.Td><StatusText color={STATUS_COLOR[r.status]}>{t(STATUS_LABEL[r.status])}</StatusText></Table.Td>
                <Table.Td ta="right">{r.affected_lot_count}</Table.Td>
                <Table.Td ta="right">{r.pending_customer_count}</Table.Td>
              </Table.Tr>
            ))}
            {rows.length === 0 && (
              <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" size="sm">{status ? t('Bu durumda geri çağırma yok') : t('Henüz geri çağırma yok')}</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      )}
      <NewRecallModal
        opened={opened}
        onClose={close}
        onDone={(id) => {
          qc.invalidateQueries({ queryKey: ['recalls'] })
          navigate(`/geri-cagirma/${id}`)
        }}
      />
    </>
  )
}

function NewRecallModal({ opened, onClose, onDone }: { opened: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const { t } = useI18n()
  const [selected, setSelected] = useState<Lot | null>(null)
  const [reason, setReason] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const reset = () => {
    setSelected(null)
    setReason('')
    setFormError(null)
  }

  const previewQuery = useQuery({
    queryKey: ['recall-preview', selected?.id],
    queryFn: () => apiGet<TraceForwardResponse>(`/lots/${selected?.id}/trace-forward`),
    enabled: !!selected,
  })

  const create = useMutation({
    mutationFn: () => apiPost<{ id: string }>('/recalls', { root_lot_id: selected?.id, reason }),
    onSuccess: (rc) => {
      reset()
      onDone(rc.id)
    },
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Modal opened={opened} onClose={() => { reset(); onClose() }} title={t('Yeni Geri Çağırma')} size={720}>
      <Stack gap="sm">
        {formError && <Alert color="red">{formError}</Alert>}
        {selected ? (
          <div>
            <Text size="sm" fw={500} mb={4}><RequiredLabel label={t('Kök lot')} filled /></Text>
            <Group justify="space-between">
              <Text fw={500}>{selected.lot_no} ({selected.item_name})</Text>
              <Button size="xs" variant="subtle" onClick={() => setSelected(null)}>{t('Değiştir')}</Button>
            </Group>
          </div>
        ) : (
          <LotSearch {...required(t('Kök lot'), false)} status="active" onSelect={setSelected} />
        )}
        {previewQuery.isLoading && <HerdLoader compact />}
        {previewQuery.data && (
          <Alert color="gold" title={t('Önizleme')}>
            <Text size="sm">
              <b>{previewQuery.data.summary.affected_lot_count}</b> {t('lot bloke edilecek; etkilenen marketler:')}{' '}
              {previewQuery.data.summary.customers.map((c) => c.customer_name).join(', ') || '—'}.
            </Text>
          </Alert>
        )}
        <Textarea {...required(t('Sebep'), !!reason)} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <ModalFoot>
          <Button onClick={() => { reset(); onClose() }}>{t('Vazgeç')}</Button>
          <Button variant="filled" color="red" loading={create.isPending} disabled={!selected || !reason} onClick={() => create.mutate()}>
            {t('Onayla ve Başlat')}
          </Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
