// "Uyarılar" sayfası: anomaly_alert listesi (bkz. docs/anomaly-integration.md). SADECE
// BİLGİLENDİRMEDİR: burada hesap yapılmaz, API'den gelen severity/mesaj/kanıt doğrudan gösterilir.
import { IconCheck } from '@tabler/icons-react'
import { Alert, Badge, Button, Group, Select, Stack, Text, Textarea } from '@mantine/core'
import { Table } from '../components/Table'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SEVERITY_COLOR, SEVERITY_LABEL, SeverityBadge } from '../components/AnomalyAlerts'
import { FilterChips, PageHeader } from '../components/Page'
import { ApiError, apiGet, apiPatch, type AnomalyAlert, type AnomalySeverity, type List, type SalesOrder } from '../lib/api'
import { alertTypeLabel, humanizeMessage } from '../lib/messages'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

const REF_TYPE_LABEL: Record<string, string> = {
  production_order: 'Dış Üretim', cutting_order: 'Parçalama', purchase_receipt: 'Alış', sales_line: 'Satış',
}

// Uyarının kaynak kaydına giden yol. sales_line uyarısında ref_id satış SATIRI id'sidir (sipariş sayfası
// yok); sipariş, ref_no'daki sipariş numarasıyla satış listesinden bulunur. Yol çözülemezse link yerine
// referans düz metin gösterilir.
const REF_LINK: Record<string, (refID: string) => string> = {
  production_order: (id) => `/dis-uretim/${id}`,
  cutting_order: (id) => `/parcalama/${id}`,
  purchase_receipt: (id) => `/alislar/${id}`,
  lot: (id) => `/izlenebilirlik?lot_id=${id}`,
  sales_order: (id) => `/satis-sevkiyat/${id}`,
}

export default function AnomalyAlerts() {
  const { t, locale } = useI18n()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [severity, setSeverity] = useState<string | null>(null)
  const [refType, setRefType] = useState<string | null>(null)
  const [acknowledged, setAcknowledged] = useState<string | null>('false')
  const [noteTarget, setNoteTarget] = useState<AnomalyAlert | null>(null)
  const [note, setNote] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['anomaly-alerts', severity, refType, acknowledged],
    queryFn: () =>
      apiGet<List<AnomalyAlert>>('/anomaly-alerts', {
        severity: severity ?? undefined, ref_type: refType ?? undefined, acknowledged: acknowledged ?? undefined,
      }),
  })

  const hasSalesLine = !!data?.items.some((a) => a.ref_type === 'sales_line')
  const salesOrders = useQuery({
    queryKey: ['sales-orders', 'index'],
    queryFn: () => apiGet<List<SalesOrder>>('/sales-orders', { limit: '1000' }),
    enabled: hasSalesLine,
  })
  const refLink = (a: AnomalyAlert): string | undefined => {
    if (a.ref_type === 'sales_line') {
      const order = salesOrders.data?.items.find((o) => o.order_no === a.ref_no)
      return order && `/satis-sevkiyat/${order.id}`
    }
    return a.ref_id ? REF_LINK[a.ref_type]?.(a.ref_id) : undefined
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['anomaly-alerts'] })
    qc.invalidateQueries({ queryKey: ['anomaly-alert-summary'] })
  }

  const ack = useMutation({
    mutationFn: (payload: { id: string; note?: string }) => apiPatch<AnomalyAlert>(`/anomaly-alerts/${payload.id}`, { acknowledged: true, note: payload.note }),
    onSuccess: () => { invalidate(); setNoteTarget(null); setNote('') },
    onError: (e) => setActionError(err(e)),
  })

  return (
    <>
      <PageHeader eyebrow={t('Üretim ve parçalamadaki sapmalar; yalnızca bilgilendirir, işlemi durdurmaz')} title={t('Uyarılar')} />
      <Group justify="space-between" mb="md">
        <FilterChips value={severity} onChange={setSeverity}
          options={(['critical', 'warning', 'info'] as AnomalySeverity[]).map((s) => ({ value: s, label: t(SEVERITY_LABEL[s]), color: SEVERITY_COLOR[s] }))} />
        <Group gap="xs">
          <Select radius="xl" w={170} placeholder={t('Kaynak')} clearable value={refType} onChange={setRefType}
            data={Object.entries(REF_TYPE_LABEL).map(([value, label]) => ({ value, label: t(label) }))} />
          <Select radius="xl" w={140} placeholder={t('Durum')} clearable value={acknowledged} onChange={setAcknowledged}
            data={[{ value: 'false', label: t('Açık') }, { value: 'true', label: t('Okundu') }]} />
        </Group>
      </Group>

      {error && <Alert color="red" mb="md">{err(error)}</Alert>}
      {actionError && <Alert color="red" mb="md" withCloseButton onClose={() => setActionError(null)}>{actionError}</Alert>}
      {isLoading && <HerdLoader />}

      {data && (
        <Table striped highlightOnHover withTableBorder verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Önem')}</Table.Th><Table.Th>{t('Tür')}</Table.Th><Table.Th>{t('Kaynak')}</Table.Th>
              <Table.Th>{t('Mesaj')}</Table.Th><Table.Th>{t('Tarih')}</Table.Th><Table.Th>{t('Durum')}</Table.Th><Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.items.map((a) => {
              const link = refLink(a)
              return (
                <Table.Tr key={a.id} onClick={link ? () => navigate(link) : undefined} style={{ cursor: link && 'pointer' }}>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}><SeverityBadge severity={a.severity} /></Table.Td>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}><Badge variant="outline" color="gray" tt="none">{alertTypeLabel(a.alert_type)}</Badge></Table.Td>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    {REF_TYPE_LABEL[a.ref_type] ? t(REF_TYPE_LABEL[a.ref_type]) : a.ref_type}
                    {link && a.ref_no ? <> — <Link to={link} onClick={(e) => e.stopPropagation()}>{a.ref_no}</Link></> : a.ref_no ? <> — {a.ref_no}</> : null}
                  </Table.Td>
                  <Table.Td maw={300}><Text size="sm">{humanizeMessage(a.message)}</Text>{a.note && <Text size="xs" c="dimmed">{t('Not: {note}', { note: a.note })}</Text>}</Table.Td>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}><Text size="xs">{new Date(a.created_at).toLocaleString(locale)}</Text></Table.Td>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    {a.acknowledged ? <StatusText>{t('Okundu')}</StatusText> : <StatusText color="red">{t('Açık')}</StatusText>}
                  </Table.Td>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    {!a.acknowledged && (
                      <Button size="compact-sm" variant="subtle" leftSection={<IconCheck size={14} />} onClick={(e) => { e.stopPropagation(); setNoteTarget(a); setNote('') }}>{t('Okundu İşaretle')}</Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              )
            })}
            {data.items.length === 0 && (
              <Table.Tr><Table.Td colSpan={7}><Text c="dimmed" size="sm">{t('Uyarı yok')}</Text></Table.Td></Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      )}

      {noteTarget && (
        <Stack gap="xs" p="md" mt="md" style={{ border: '1px solid var(--app-border)', borderRadius: 'var(--mantine-radius-lg)' }}>
          <Text fw={500}>{t('Okundu işaretle: {type}', { type: alertTypeLabel(noteTarget.alert_type) })}</Text>
          <Textarea placeholder={t('Not (opsiyonel)')} value={note} onChange={(e) => setNote(e.currentTarget.value)} autosize minRows={1} />
          <Group justify="flex-end" gap="xs">
            <Button size="xs" onClick={() => setNoteTarget(null)}>{t('Vazgeç')}</Button>
            <Button variant="filled" size="xs" loading={ack.isPending} onClick={() => ack.mutate({ id: noteTarget.id, note: note || undefined })}>
              {t('Onayla')}
            </Button>
          </Group>
        </Stack>
      )}
    </>
  )
}
