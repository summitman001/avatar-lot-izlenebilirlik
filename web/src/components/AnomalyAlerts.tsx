// Anomali uyarıları için paylaşılan görsel parçalar (bkz. docs/anomaly-integration.md).
// SADECE BİLGİLENDİRMEDİR: hiçbir uyarı bir lotu bloke etmez veya bir işlemi reddetmez; bu bileşenler
// de hesap yapmaz, yalnızca API'den geleni gösterir.
import { IconCheck } from '@tabler/icons-react'
import { Badge, Box, Button, Card, Group, Stack, Text, Textarea } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError, apiPatch, type AnomalyAlert, type AnomalySeverity } from '../lib/api'
import { alertTypeLabel, humanizeMessage } from '../lib/messages'
import { StatusText } from './StatusText'
import { t, useI18n } from '../lib/i18n'

export const SEVERITY_COLOR: Record<AnomalySeverity, string> = { critical: 'red', warning: 'gold', info: 'gray' }
export const SEVERITY_LABEL: Record<AnomalySeverity, string> = { critical: 'Kritik', warning: 'Uyarı', info: 'Bilgi' }

export function SeverityBadge({ severity }: { severity: AnomalySeverity }) {
  const { t } = useI18n()
  return <StatusText color={SEVERITY_COLOR[severity]} critical={severity === 'critical'}>{t(SEVERITY_LABEL[severity])}</StatusText>
}

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

// AnomalyAlertsCard: bir siparişin (production/cutting) detay sayfasına gömülen uyarı kartı.
export function AnomalyAlertsCard({ alerts, queryKeysToInvalidate }: { alerts: AnomalyAlert[]; queryKeysToInvalidate: unknown[][] }) {
  const { t } = useI18n()
  if (alerts.length === 0) return null
  return (
    <Card withBorder>
      <Text fw={600} mb="xs">{t('Anomali Uyarıları')}</Text>
      {alerts.map((a) => <AlertRow key={a.id} alert={a} queryKeysToInvalidate={queryKeysToInvalidate} />)}
      <Text size="xs" c="dimmed" mt="xs">
        {t('Bu uyarılar sadece bilgilendirmedir; hiçbir lotu bloke etmez veya işlemi reddetmez.')}
      </Text>
    </Card>
  )
}

export function AlertRow({ alert: a, queryKeysToInvalidate }: { alert: AnomalyAlert; queryKeysToInvalidate: unknown[][] }) {
  const { t, locale } = useI18n()
  const qc = useQueryClient()
  const [note, setNote] = useState(a.note ?? '')
  const [editing, setEditing] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const ack = useMutation({
    mutationFn: (payload: { acknowledged?: boolean; note?: string }) => apiPatch<AnomalyAlert>(`/anomaly-alerts/${a.id}`, payload),
    onSuccess: () => {
      setEditing(false)
      setFormError(null)
      for (const key of queryKeysToInvalidate) qc.invalidateQueries({ queryKey: key })
    },
    onError: (e) => setFormError(err(e)),
  })

  return (
    <Box py="sm" style={{ borderTop: '1px solid var(--app-border)' }}>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Stack gap={4} style={{ flex: 1 }}>
          <Group gap="xs">
            <SeverityBadge severity={a.severity} />
            <Badge variant="outline" color="gray" tt="none">{alertTypeLabel(a.alert_type)}</Badge>
            {a.acknowledged && <Badge variant="outline" color="brand">{t('Okundu')}</Badge>}
          </Group>
          <Text size="sm">{humanizeMessage(a.message)}</Text>
          {a.note && <Text size="xs" c="dimmed">{t('Not: {note}', { note: a.note })}</Text>}
          <Text size="xs" c="dimmed">{new Date(a.created_at).toLocaleString(locale)}</Text>
        </Stack>
        {!a.acknowledged && !editing && (
          <Button size="compact-sm" variant="subtle" leftSection={<IconCheck size={14} />} onClick={() => setEditing(true)}>{t('Okundu İşaretle')}</Button>
        )}
      </Group>
      {editing && (
        <Stack gap="xs" mt="sm">
          {formError && <Text size="xs" c="red">{formError}</Text>}
          <Textarea placeholder={t('Not (opsiyonel)')} value={note} onChange={(e) => setNote(e.currentTarget.value)} autosize minRows={1} />
          <Group justify="flex-end" gap="xs">
            <Button size="xs" onClick={() => setEditing(false)}>{t('Vazgeç')}</Button>
            <Button variant="filled" size="xs" loading={ack.isPending} onClick={() => ack.mutate({ acknowledged: true, note: note || undefined })}>
              {t('Onayla')}
            </Button>
          </Group>
        </Stack>
      )}
    </Box>
  )
}
