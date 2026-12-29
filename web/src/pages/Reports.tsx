import { Stack, Tabs } from '@mantine/core'
import { PageHeader } from '../components/Page'
import InventoryValuation from '../components/reports/InventoryValuation'
import LotProfitability from '../components/reports/LotProfitability'
import ProductionCosts from '../components/reports/ProductionCosts'
import YieldComparison from '../components/reports/YieldComparison'
import { useI18n } from '../lib/i18n'

// keepMounted={false}: yalnız açık sekmenin raporu istenir ve yazdırılır.
export default function Reports() {
  const { t } = useI18n()
  return (
    <Stack className="reports-page">
      <PageHeader mb="xs" eyebrow={t('Parçalama, dış üretim ve stok')} title={t('Raporlar')} />
      <Tabs defaultValue="profit" keepMounted={false}>
        <Tabs.List className="no-print" mb="md">
          <Tabs.Tab value="profit">{t('Parti Kârlılığı')}</Tabs.Tab>
          <Tabs.Tab value="yield">{t('Verim Karşılaştırması')}</Tabs.Tab>
          <Tabs.Tab value="production">{t('Üretim ve Tam Maliyet')}</Tabs.Tab>
          <Tabs.Tab value="inventory">{t('Ay Sonu Stok Değerleme')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="profit"><LotProfitability /></Tabs.Panel>
        <Tabs.Panel value="yield"><YieldComparison /></Tabs.Panel>
        <Tabs.Panel value="production"><ProductionCosts /></Tabs.Panel>
        <Tabs.Panel value="inventory"><InventoryValuation /></Tabs.Panel>
      </Tabs>
    </Stack>
  )
}
