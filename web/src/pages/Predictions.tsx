import { Alert, Anchor, Card, Group, SimpleGrid, Select, Stack, Text } from '@mantine/core'
import { Table } from '../components/Table'
import { useQuery } from '@tanstack/react-query'
import { Fragment, useState } from 'react'
import { FilterChips, PageHeader } from '../components/Page'
import { Link } from 'react-router-dom'
import {
  ApiError, apiGet, type List, type PredictionListItem, type PredictionSummary, type PredictionTargetType,
} from '../lib/api'
import { num, pct } from '../lib/format'
import { modelLabel } from '../lib/messages'
import { StatusText } from '../components/StatusText'
import HerdLoader from '../components/HerdLoader'
import { t, useI18n } from '../lib/i18n'

function err(e: unknown): string {
  return e instanceof ApiError ? e.message : t('Bilinmeyen hata')
}

const TARGET_LABEL: Record<PredictionTargetType, string> = { production: 'Dış Üretim', cutting: 'Parçalama' }
const TARGET_LINK: Record<PredictionTargetType, string> = { production: '/dis-uretim', cutting: '/parcalama' }
const STAGE_LABEL: Record<string, string> = { draft: 'Taslak', materials_sent: 'Hammadde Sevk Edildi' }
const PART_LABEL: Record<string, string> = {
  but: 'But', kol: 'Kol', sirt: 'Sırt', kaburga: 'Kaburga', gerdan: 'Gerdan', kiyma: 'Kıyma', fire: 'Fire',
}

const ML_REPORT_URL = 'https://github.com/summitman001/avatar-lot-izlenebilirlik/blob/main/docs/ml-report.md'

function SummaryCard({ title, link, entry }: { title: string; link: string; entry: PredictionSummary['production'] | undefined }) {
  const { t } = useI18n()
  return (
    <Card withBorder component={Link} to={link} style={{ textDecoration: 'none' }}>
      <Text fw={600} mb="sm">{title}</Text>
      <SimpleGrid cols={4}>
        <div>
          <Text size="xs" c="dimmed">{t('Kayıt')}</Text>
          <Text fw={700} size="xl">{entry?.count ?? '—'}</Text>
        </div>
        <div>
          <Text size="xs" c="dimmed">{t('Gerçeği Girilmiş')}</Text>
          <Text fw={700} size="xl">{entry?.count_with_actual ?? '—'}</Text>
        </div>
        <div>
          <Text size="xs" c="dimmed">{t('MAE')}</Text>
          <Text fw={700} size="xl">{num(entry?.mae)}</Text>
        </div>
        <div>
          <Text size="xs" c="dimmed">{t('MAPE')}</Text>
          <Text fw={700} size="xl">{pct(entry?.mape)}</Text>
        </div>
      </SimpleGrid>
    </Card>
  )
}

function errorBadgeColor(pct: string | null): string | undefined {
  if (pct == null) return undefined
  const n = Number(pct)
  if (n >= 15) return 'red'
  if (n >= 5) return 'gold'
  return 'brand'
}

function PartsBreakdown({ parts }: { parts: PredictionListItem['parts'] }) {
  const { t } = useI18n()
  if (!parts || parts.length === 0) return <Text size="sm" c="dimmed">{t('Fiili ağırlık henüz girilmemiş.')}</Text>
  return (
    <Table withColumnBorders>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{t('Parça')}</Table.Th>
          <Table.Th ta="right">{t('Beklenen (kg)')}</Table.Th>
          <Table.Th ta="right">{t('Gerçek (kg)')}</Table.Th>
          <Table.Th ta="right">{t('Fark (kg)')}</Table.Th>
          <Table.Th ta="right">{t('Fark (%)')}</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {parts.map((p) => (
          <Table.Tr key={p.part_key}>
            <Table.Td>{PART_LABEL[p.part_key] ? t(PART_LABEL[p.part_key]) : p.part_key}</Table.Td>
            <Table.Td ta="right">{num(p.predicted_kg)}</Table.Td>
            <Table.Td ta="right">{num(p.actual_kg)}</Table.Td>
            <Table.Td ta="right">{num(p.diff_kg)}</Table.Td>
            <Table.Td ta="right">
              {p.diff_pct != null ? (
                <StatusText color={errorBadgeColor(p.diff_pct)}>{pct(p.diff_pct)}</StatusText>
              ) : '—'}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

export default function Predictions() {
  const { t, locale } = useI18n()
  const [targetType, setTargetType] = useState<string | null>(null)
  const [hasActual, setHasActual] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const summary = useQuery({
    queryKey: ['predictions-summary'],
    queryFn: () => apiGet<PredictionSummary>('/predictions/summary'),
    refetchInterval: 15_000,
  })
  const list = useQuery({
    queryKey: ['predictions', targetType, hasActual],
    queryFn: () =>
      apiGet<List<PredictionListItem>>('/predictions', {
        target_type: targetType ?? undefined,
        has_actual: hasActual ?? undefined,
        limit: '200',
      }),
  })

  return (
    <Stack>
      <PageHeader mb="xs" title={t('Tahminler')} eyebrow={<>
        {t('Modeller sentetik veri ile eğitilmiştir; ayrıntılı değerlendirme için')}{' '}
        <Anchor href={ML_REPORT_URL} target="_blank" rel="noreferrer" size="sm">docs/ml-report.md</Anchor>
      </>} />

      {summary.error && <Alert color="red">{err(summary.error)}</Alert>}
      {summary.isLoading && <HerdLoader />}
      {summary.data && (
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          <SummaryCard title={t('Dış Üretim — Teslim Edilen Adet')} link="/dis-uretim" entry={summary.data.production} />
          <SummaryCard title={t('Parçalama — Parça Ağırlığı (kg)')} link="/parcalama" entry={summary.data.cutting} />
        </SimpleGrid>
      )}

      <Group justify="space-between">
        <FilterChips value={targetType} onChange={setTargetType}
          options={[{ value: 'production', label: t('Dış Üretim'), color: 'brand' }, { value: 'cutting', label: t('Parçalama'), color: 'gold' }]} />
        <Select radius="xl" w={230} placeholder={t('Gerçekleşme')} clearable
          data={[{ value: 'true', label: t('Sadece gerçeği girilmiş') }, { value: 'false', label: t('Sadece bekleyen') }]}
          value={hasActual} onChange={setHasActual} />
      </Group>

      {list.error && <Alert color="red">{err(list.error)}</Alert>}
      {list.isLoading && <HerdLoader />}
      {list.data && (
        <Table striped highlightOnHover withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('Tarih')}</Table.Th>
              <Table.Th>{t('Tür')}</Table.Th>
              <Table.Th>{t('Emir No')}</Table.Th>
              <Table.Th>{t('Model')}</Table.Th>
              <Table.Th ta="right">{t('Tahmin')}</Table.Th>
              <Table.Th ta="right">{t('Gerçek')}</Table.Th>
              <Table.Th ta="right">{t('Sapma')}</Table.Th>
              <Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.data.items.map((it) => {
              const isOpen = expanded === it.id
              const canExpand = it.target_type === 'cutting' && it.has_actual
              return (
                <Fragment key={it.id}>
                  <Table.Tr
                    style={{ cursor: canExpand ? 'pointer' : undefined }}
                    onClick={() => canExpand && setExpanded(isOpen ? null : it.id)}
                  >
                    <Table.Td>{new Date(it.created_at).toLocaleString(locale)}</Table.Td>
                    <Table.Td>
                      {t(TARGET_LABEL[it.target_type])}
                      {it.stage && <Text span size="xs" c="dimmed" ml={4}>({STAGE_LABEL[it.stage] ? t(STAGE_LABEL[it.stage]) : it.stage})</Text>}
                    </Table.Td>
                    <Table.Td>
                      {it.ref_no ? <Link to={`${TARGET_LINK[it.target_type]}/${it.ref_id}`}>{it.ref_no}</Link> : '—'}
                    </Table.Td>
                    <Table.Td>
                      {modelLabel(it.model_name)}
                    </Table.Td>
                    <Table.Td ta="right">{num(it.predicted_value)} {it.metric_unit}</Table.Td>
                    <Table.Td ta="right">{num(it.actual_value)} {it.has_actual ? it.metric_unit : ''}</Table.Td>
                    <Table.Td ta="right">
                      {it.error_pct != null ? (
                        <StatusText color={errorBadgeColor(it.error_pct)}>
                          {num(it.error_abs)} {it.metric_unit} ({pct(it.error_pct)})
                        </StatusText>
                      ) : (
                        <Text size="xs" c="dimmed">{t('bekliyor')}</Text>
                      )}
                    </Table.Td>
                    <Table.Td>{canExpand && (isOpen ? '▲' : '▼')}</Table.Td>
                  </Table.Tr>
                  {isOpen && canExpand && (
                    <Table.Tr>
                      <Table.Td colSpan={8}>
                        <PartsBreakdown parts={it.parts} />
                      </Table.Td>
                    </Table.Tr>
                  )}
                </Fragment>
              )
            })}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  )
}
