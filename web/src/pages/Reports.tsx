import { Stack, Tabs } from '@mantine/core'
import { PageHeader } from '../components/Page'
import InventoryValuation from '../components/reports/InventoryValuation'
import LotProfitability from '../components/reports/LotProfitability'
import ProductionCosts from '../components/reports/ProductionCosts'
import YieldComparison from '../components/reports/YieldComparison'

// keepMounted={false}: yalnız açık sekmenin raporu istenir ve yazdırılır.
export default function Reports() {
  return (
    <Stack className="reports-page">
      <PageHeader mb="xs" eyebrow="Parçalama, dış üretim ve stok" title="Raporlar" />
      <Tabs defaultValue="profit" keepMounted={false}>
        <Tabs.List className="no-print" mb="md">
          <Tabs.Tab value="profit">Parti Kârlılığı</Tabs.Tab>
          <Tabs.Tab value="yield">Verim Karşılaştırması</Tabs.Tab>
          <Tabs.Tab value="production">Üretim ve Tam Maliyet</Tabs.Tab>
          <Tabs.Tab value="inventory">Ay Sonu Stok Değerleme</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="profit"><LotProfitability /></Tabs.Panel>
        <Tabs.Panel value="yield"><YieldComparison /></Tabs.Panel>
        <Tabs.Panel value="production"><ProductionCosts /></Tabs.Panel>
        <Tabs.Panel value="inventory"><InventoryValuation /></Tabs.Panel>
      </Tabs>
    </Stack>
  )
}
