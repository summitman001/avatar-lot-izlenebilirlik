import { ActionIcon, Alert, Button, FileButton, Group, Modal, Text, Tooltip } from '@mantine/core'
import { Table } from '../components/Table'
import { IconTrash, IconUpload } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FilterChips, PageHeader, SUMMARY_LIMIT, countBy } from '../components/Page'
import { StatusText } from '../components/StatusText'
import {
  ApiError, apiDelete, apiGet, apiUpload, type InvoiceImportDetail, type InvoiceImportListItem, type List,
} from '../lib/api'
import { ModalFoot } from '../components/FormModal'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  extracted: { label: 'Öneri bekliyor', color: 'gold' },
  confirmed: { label: 'Onaylandı', color: 'brand' },
  discarded: { label: 'İptal', color: 'gray' },
}

export default function InvoiceImports() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [status, setStatus] = useState<string | null>(null)
  const { data, isLoading, error } = useQuery({
    queryKey: ['invoice-imports'],
    queryFn: () => apiGet<List<InvoiceImportListItem>>('/invoice-imports', { limit: String(SUMMARY_LIMIT) }),
    refetchInterval: 10_000,
  })
  const byStatus = countBy(data?.items, (i) => i.status)
  const rows = data?.items.filter((i) => !status || i.status === status) ?? []

  const upload = useMutation({
    mutationFn: (file: File) => apiUpload<InvoiceImportDetail>('/invoice-imports', file),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['invoice-imports'] })
      navigate(`/fatura-okuma/${created.id}`)
    },
  })

  const [toDelete, setToDelete] = useState<InvoiceImportListItem | null>(null)
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/invoice-imports/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoice-imports'] })
      setToDelete(null)
    },
  })

  return (
    <>
      <PageHeader eyebrow={t('Fatura ve irsaliyeden okunan öneriler; onaylanınca alış fişi olur')} title={t('Fatura Okuma')}
        actions={
          <FileButton onChange={(f) => f && upload.mutate(f)} accept="image/png,image/jpeg,application/pdf">
            {(props) => (
              <Button {...props} leftSection={<IconUpload size={16} />} loading={upload.isPending}>
                {t('Fatura/İrsaliye Yükle')}
              </Button>
            )}
          </FileButton>
        } />
      <Alert color="gray" mb="md">
        {t('Bunlar OCR önerileridir. Onaylamadan hiçbir kayıt oluşturulmaz.')}
      </Alert>

      {upload.isError && <Alert color="red" mb="md">{err(upload.error)}</Alert>}
      {error && <Alert color="red">{err(error)}</Alert>}
      <Group mb="md">
        <FilterChips value={status} onChange={setStatus} allCount={data?.items.length}
          options={Object.entries(STATUS_LABEL).map(([value, st]) => ({ value, label: t(st.label), count: byStatus[value] ?? 0, color: st.color }))} />
      </Group>
      {isLoading && <HerdLoader />}
      {data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Dosya Adı')}</Table.Th>
              <Table.Th>{t('Yükleme Tarihi')}</Table.Th>
              <Table.Th ta="right">{t('Genel Güven')}</Table.Th>
              <Table.Th>{t('Durum')}</Table.Th>
              <Table.Th>{t('Oluşan Fiş')}</Table.Th>
              <Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((it) => {
              const st = STATUS_LABEL[it.status] ?? { label: it.status, color: 'gray' }
              return (
                <Table.Tr key={it.id} onClick={() => navigate(`/fatura-okuma/${it.id}`)} style={{ cursor: 'pointer' }}>
                  <Table.Td>{it.file_name}</Table.Td>
                  <Table.Td>{new Date(it.uploaded_at).toLocaleString(locale)}</Table.Td>
                  <Table.Td ta="right">%{Math.round(it.overall_confidence * 100)}</Table.Td>
                  <Table.Td><StatusText color={st.color}>{t(st.label)}</StatusText></Table.Td>
                  <Table.Td>
                    {it.purchase_receipt_doc_no ? (
                      <Text
                        span c="var(--mantine-color-anchor)" fw={600} style={{ cursor: 'pointer' }}
                        onClick={(e) => { e.stopPropagation(); navigate(`/alislar/${it.purchase_receipt_id}`) }}
                      >
                        {it.purchase_receipt_doc_no}
                      </Text>
                    ) : '—'}
                  </Table.Td>
                  <Table.Td ta="right" w={48} onClick={(e) => e.stopPropagation()}>
                    <Tooltip label={it.status === 'confirmed' ? t('Onaylanan belge alış fişinin kaynağıdır, silinemez') : t('Belgeyi sil')}>
                      <ActionIcon variant="subtle" color="red" aria-label={t('Belgeyi sil')} data-disabled={it.status === 'confirmed' || undefined}
                        onClick={() => { if (it.status !== 'confirmed') { remove.reset(); setToDelete(it) } }}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Table.Td>
                </Table.Tr>
              )
            })}
            {rows.length === 0 && (
              <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" ta="center">{status ? t('Bu durumda belge yok') : t('Henüz yüklenen fatura yok')}</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      )}
      <Modal opened={!!toDelete} onClose={() => setToDelete(null)} title={t('Belgeyi sil')}>
        {remove.isError && <Alert color="red" mb="sm">{err(remove.error)}</Alert>}
        <Text size="sm" mb="md">
          <b>{toDelete?.file_name}</b> {t('ve okunan öneriler silinecek. Bu işlem geri alınamaz; stok ve alış kayıtları etkilenmez.')}
        </Text>
        <ModalFoot>
          <Button onClick={() => setToDelete(null)}>{t('Vazgeç')}</Button>
          <Button variant="filled" color="red" loading={remove.isPending} onClick={() => toDelete && remove.mutate(toDelete.id)}>{t('Sil')}</Button>
        </ModalFoot>
      </Modal>
    </>
  )
}
