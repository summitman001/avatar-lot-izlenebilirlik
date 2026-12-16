import { Alert, Button, Card, Group, Loader, NumberInput, Radio, Stack, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { PageHeader } from '../components/Page'
import { apiGet, apiPut, type AppSettings, type CuttingAllocationMethod } from '../lib/api'
import { ALLOCATION_METHOD_LABEL } from '../lib/messages'

const METHOD_HELP: Record<CuttingAllocationMethod, string> = {
  quantity: 'Alış maliyeti parçalara ağırlıkları oranında dağıtılır; her parçanın kg maliyeti aynı olur.',
  value: 'Alış maliyeti parçalara satış değerleri oranında dağıtılır; değerli parça daha çok maliyet taşır.',
  manual: 'Her parçanın kg maliyeti elle girilir; toplamı alış maliyetini tutmadan emir kapatılamaz.',
}

export default function Settings() {
  const { data, isLoading, error } = useQuery({ queryKey: ['settings'], queryFn: () => apiGet<AppSettings>('/settings') })
  return (
    <>
      <PageHeader eyebrow="Tüm kullanıcılar için geçerli varsayılanlar" title="Ayarlar" />
      {error && <Alert color="red">{error.message}</Alert>}
      {isLoading && <Loader />}
      {data && <SettingsForm initial={data} />}
    </>
  )
}

function SettingsForm({ initial }: { initial: AppSettings }) {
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
        <Title order={3}>Parçalama</Title>
        <Radio.Group
          label="Varsayılan maliyet dağıtım yöntemi"
          description="Yeni parçalama emrinde seçili gelir; emir taslakken değiştirilebilir."
          value={method}
          onChange={(v) => { setMethod(v as CuttingAllocationMethod); save.reset() }}
        >
          <Stack gap="sm" mt="xs">
            {(Object.keys(ALLOCATION_METHOD_LABEL) as CuttingAllocationMethod[]).map((m) => (
              <Radio key={m} value={m} label={ALLOCATION_METHOD_LABEL[m]} description={METHOD_HELP[m]} />
            ))}
          </Stack>
        </Radio.Group>
        <NumberInput
          label="Ağırlık dengesi toleransı (kg)"
          description="Giriş ağırlığı ile parçaların toplamı arasında bu kadar fark olsa da emir kapatılabilir. Önerilen: 0,050 kg."
          maw={320}
          min={0}
          max={5}
          step={0.005}
          decimalScale={3}
          fixedDecimalScale
          value={tolerance}
          onChange={(v) => { setTolerance(v === '' ? '' : Number(v)); save.reset() }}
          error={tolerance === '' ? 'Tolerans boş bırakılamaz (0 ile 5 kg arası)' : undefined}
        />
        {save.error && <Alert color="red">{save.error.message}</Alert>}
        {save.isSuccess && <Alert color="green">Ayarlar kaydedildi.</Alert>}
        <Group justify="flex-end">
          <Button variant="filled" loading={save.isPending} disabled={tolerance === ''} onClick={() => save.mutate()}>Kaydet</Button>
        </Group>
      </Stack>
    </Card>
  )
}
