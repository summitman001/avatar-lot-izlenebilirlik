import { Alert, Button, Card, Group, NumberInput, PasswordInput, Radio, Select, Stack, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { PageHeader } from '../components/Page'
import { apiGet, apiPut, type AppSettings, type ChatModel, type CuttingAllocationMethod, type List } from '../lib/api'
import { ALLOCATION_METHOD_LABEL } from '../lib/messages'
import HerdLoader from '../components/HerdLoader'
import { useI18n } from '../lib/i18n'

const METHOD_HELP: Record<CuttingAllocationMethod, string> = {
  quantity: 'Alış maliyeti parçalara ağırlıkları oranında dağıtılır; her parçanın kg maliyeti aynı olur.',
  value: 'Alış maliyeti parçalara satış değerleri oranında dağıtılır; değerli parça daha çok maliyet taşır.',
  manual: 'Her parçanın kg maliyeti elle girilir; toplamı alış maliyetini tutmadan emir kapatılamaz.',
}

export default function Settings() {
  const { t } = useI18n()
  const { data, isLoading, error } = useQuery({ queryKey: ['settings'], queryFn: () => apiGet<AppSettings>('/settings') })
  return (
    <>
      <PageHeader eyebrow={t('Tüm kullanıcılar için geçerli varsayılanlar')} title={t('Ayarlar')} />
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <HerdLoader />}
      {data && <Stack><SettingsForm initial={data} /><AssistantForm initial={data} /></Stack>}
    </>
  )
}

function SettingsForm({ initial }: { initial: AppSettings }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [method, setMethod] = useState(initial.cutting_default_allocation_method)
  const [tolerance, setTolerance] = useState<number | ''>(Number(initial.cutting_weight_tolerance_kg))
  const save = useMutation({
    mutationFn: () => apiPut<AppSettings>('/settings', {
      cutting_default_allocation_method: method,
      cutting_weight_tolerance_kg: Number(tolerance).toFixed(3),
    }),
    onSuccess: (s) => qc.setQueryData(['settings'], s),
  })

  return (
    <Card withBorder maw={720}>
      <Stack>
        <Title order={3}>{t('Parçalama')}</Title>
        <Radio.Group
          label={t('Varsayılan maliyet dağıtım yöntemi')}
          description={t('Yeni parçalama emrinde seçili gelir; emir taslakken değiştirilebilir.')}
          value={method}
          onChange={(v) => { setMethod(v as CuttingAllocationMethod); save.reset() }}
        >
          <Stack gap="sm" mt="xs">
            {(Object.keys(ALLOCATION_METHOD_LABEL) as CuttingAllocationMethod[]).map((m) => (
              <Radio key={m} value={m} label={t(ALLOCATION_METHOD_LABEL[m])} description={t(METHOD_HELP[m])} />
            ))}
          </Stack>
        </Radio.Group>
        <NumberInput
          label={t('Ağırlık dengesi toleransı (kg)')}
          description={t('Giriş ağırlığı ile parçaların toplamı arasında bu kadar fark olsa da emir kapatılabilir. Önerilen: 0,050 kg.')}
          maw={320}
          min={0}
          max={5}
          step={0.005}
          decimalScale={3}
          fixedDecimalScale
          value={tolerance}
          onChange={(v) => { setTolerance(v === '' ? '' : Number(v)); save.reset() }}
          error={tolerance === '' ? t('Tolerans boş bırakılamaz (0 ile 5 kg arası)') : undefined}
        />
        {save.error && <Alert color="red">{save.error.message}</Alert>}
        {save.isSuccess && <Alert color="green">{t('Ayarlar kaydedildi.')}</Alert>}
        <Group justify="flex-end">
          <Button variant="filled" loading={save.isPending} disabled={tolerance === ''} onClick={() => save.mutate()}>{t('Kaydet')}</Button>
        </Group>
      </Stack>
    </Card>
  )
}

// Asistan ayarları (docs/chatbot.md). Kayıtlı anahtar geri gösterilmez; kutu boş bırakılırsa değişmez.
function AssistantForm({ initial }: { initial: AppSettings }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState<string | null>(initial.chatbot_model || null)
  const models = useQuery({
    queryKey: ['chat-models'], queryFn: () => apiGet<List<ChatModel>>('/chat/models'), staleTime: 10 * 60_000,
  })
  const save = useMutation({
    mutationFn: (body: { chatbot_api_key?: string; chatbot_model?: string }) => apiPut<AppSettings>('/settings', body),
    onSuccess: (s) => { qc.setQueryData(['settings'], s); setApiKey('') },
  })
  const options = (models.data?.items ?? []).map((m) => ({ value: m.id, label: m.name }))
  // Kayıtlı model listeden kalkmışsa da (ya da liste gelmediyse) seçim boş görünmesin.
  if (model && !options.some((o) => o.value === model)) options.unshift({ value: model, label: model })

  return (
    <Card withBorder maw={720}>
      <form onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ chatbot_api_key: apiKey.trim() || undefined, chatbot_model: model ?? '' })
      }}>
        <Stack>
          <Title order={3}>{t('Asistan')}</Title>
          <PasswordInput
            label={t('OpenRouter API anahtarı')}
            placeholder={initial.chatbot_api_key_set ? t('Kayıtlı') : 'sk-or-…'}
            autoComplete="off"
            maw={480}
            value={apiKey}
            onChange={(e) => { setApiKey(e.currentTarget.value); save.reset() }}
          />
          <Select
            label={t('Model')}
            placeholder={models.isLoading ? t('Modeller yükleniyor') : t('Model seçin')}
            nothingFoundMessage={t('Model bulunamadı')}
            searchable
            limit={100}
            maw={480}
            data={options}
            value={model}
            onChange={(v) => { setModel(v); save.reset() }}
            error={models.error?.message}
          />
          {save.error && <Alert color="red">{save.error.message}</Alert>}
          {save.isSuccess && <Alert color="green">{t('Ayarlar kaydedildi.')}</Alert>}
          <Group justify="flex-end">
            {initial.chatbot_api_key_set && (
              <Button color="red" disabled={save.isPending} onClick={() => save.mutate({ chatbot_api_key: '' })}>{t('Anahtarı sil')}</Button>
            )}
            <Button type="submit" variant="filled" loading={save.isPending} disabled={!apiKey.trim() && !model}>{t('Kaydet')}</Button>
          </Group>
        </Stack>
      </form>
    </Card>
  )
}
