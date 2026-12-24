import {
  ActionIcon, AppShell, Group, Indicator, Kbd, Popover, Select, Text, Tooltip, UnstyledButton,
  useComputedColorScheme, useMantineColorScheme, type ComboboxItem, type OptionsFilter,
} from '@mantine/core'
import { useHotkeys, useLocalStorage } from '@mantine/hooks'
import {
  IconAlertTriangle, IconArrowBackUp, IconArrowsExchange, IconBell, IconBox, IconBuildingFactory2, IconChartLine, IconChevronRight, IconDotsCircleHorizontal, IconFileInvoice,
  IconLayoutDashboard, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconMeat, IconMoon, IconRoute, IconScale, IconSearch, IconShoppingCart, IconStack2,
  IconRecycle, IconReportAnalytics, IconSettings, IconSun, IconTruckDelivery,
} from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { NavLink as RouterLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { API_URL, apiGet, type AnomalyAlertSummary } from './lib/api'
import ChatPanel from './components/ChatPanel'
import { BusyHerd, RouteHerd } from './components/HerdLoader'
import AnimalIntakeDetail from './pages/AnimalIntakeDetail'
import AnimalIntakes from './pages/AnimalIntakes'
import AnomalyAlertsPage from './pages/AnomalyAlerts'
import CuttingOrderDetail from './pages/CuttingOrderDetail'
import CuttingOrders from './pages/CuttingOrders'
import CuttingRecipes from './pages/CuttingRecipes'
import Dashboard from './pages/Dashboard'
import InvoiceImportDetail from './pages/InvoiceImportDetail'
import InvoiceImports from './pages/InvoiceImports'
import LotDetail from './pages/LotDetail'
import Lots from './pages/Lots'
import NotFound from './pages/NotFound'
import ProductionOrderDetail from './pages/ProductionOrderDetail'
import ProductionOrders from './pages/ProductionOrders'
import Products from './pages/Products'
import Predictions from './pages/Predictions'
import PurchaseReceiptDetail from './pages/PurchaseReceiptDetail'
import Purchases from './pages/Purchases'
import RecallDetail from './pages/RecallDetail'
import Reprocess from './pages/Reprocess'
import Recalls from './pages/Recalls'
import SalesOrderDetail from './pages/SalesOrderDetail'
import SalesOrders from './pages/SalesOrders'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import StockMovements from './pages/StockMovements'
import Traceability from './pages/Traceability'

// Sayfalar: sol menü, sayfa araması ve Genel Bakış ızgarası aynı listeyi kullanır.
const SECTIONS = [
  { title: 'Stok', pages: [
    { path: '/urunler', label: 'Ürünler', icon: IconBox },
    { path: '/lotlar', label: 'Lotlar', icon: IconStack2 },
    { path: '/stok-hareketleri', label: 'Stok Hareketleri', icon: IconArrowsExchange },
  ] },
  { title: 'Alış', pages: [
    { path: '/alislar', label: 'Alışlar', icon: IconTruckDelivery },
    { path: '/hayvan-girisi', label: 'Hayvan Alımı', icon: IconScale },
    { path: '/fatura-okuma', label: 'Fatura Okuma', icon: IconFileInvoice },
  ] },
  { title: 'Üretim', pages: [
    { path: '/dis-uretim', label: 'Dış Üretim', icon: IconBuildingFactory2 },
    { path: '/parcalama', label: 'Parçalama', icon: IconMeat },
    { path: '/yeniden-isleme', label: 'Yeniden İşleme', icon: IconRecycle },
  ] },
  { title: 'Satış ve Takip', pages: [
    { path: '/satis-sevkiyat', label: 'Satış/Sevkiyat', icon: IconShoppingCart },
    { path: '/izlenebilirlik', label: 'İzlenebilirlik', icon: IconRoute },
    { path: '/geri-cagirma', label: 'Geri Çağırma', icon: IconArrowBackUp },
  ] },
]

// Menüde "Dahası" altında açılan sayfalar.
const MORE = [
  { path: '/tahminler', label: 'Tahminler', icon: IconChartLine },
  { path: '/uyarilar', label: 'Uyarılar', icon: IconAlertTriangle },
  { path: '/raporlar', label: 'Raporlar', icon: IconReportAnalytics },
  { path: '/ayarlar', label: 'Ayarlar', icon: IconSettings },
]

const HOME = { path: '/', label: 'Dashboard', icon: IconLayoutDashboard }
const PAGES = [...SECTIONS.flatMap((s) => s.pages), ...MORE]

function ApiStatus() {
  const { isSuccess, isError, isLoading } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiGet<{ status: string }>('/health'),
    refetchInterval: 15_000,
  })
  const label = isLoading ? 'API kontrol ediliyor' : isSuccess ? 'API bağlı' : 'API erişilemiyor'
  return (
    <Group gap={8} wrap="nowrap" title={`API: ${API_URL}`} role="status" aria-label={label}>
      <span className="status-dot" data-state={isSuccess ? 'ok' : isError ? 'error' : 'wait'} />
      <Text size="sm" fw={500} c={isError ? 'red' : 'dimmed'} visibleFrom="md">{label}</Text>
    </Group>
  )
}

// Açık anomali uyarısı özeti (bkz. docs/anomaly-integration.md); zil ve menü rozeti aynı sorguyu paylaşır.
function useAlertSummary() {
  return useQuery({
    queryKey: ['anomaly-alert-summary'],
    queryFn: () => apiGet<AnomalyAlertSummary>('/anomaly-alerts/summary'),
    refetchInterval: 15_000,
  })
}

function AlertsBell() {
  const critical = useAlertSummary().data?.critical ?? 0
  return (
    <Tooltip label={critical ? `${critical} kritik uyarı` : 'Uyarılar'}>
      <Indicator label={critical} size={18} color="red" offset={4} disabled={!critical}>
        <ActionIcon component={RouterLink} to="/uyarilar" size={36} aria-label="Uyarılar">
          <IconBell size={18} />
        </ActionIcon>
      </Indicator>
    </Tooltip>
  )
}

// Türkçe büyük/küçük harf: "izl" aramasının "İzlenebilirlik"i bulması için.
const trLower = (s: string) => s.toLocaleLowerCase('tr')
const menuFilter: OptionsFilter = ({ options, search }) =>
  (options as ComboboxItem[]).filter((o) => trLower(o.label).includes(trLower(search.trim())))

// Sayfaya atla (Ctrl/⌘+K). Seçim tutulmaz; seçilen sayfaya gidilir, kutu boşalır.
function PageSearch() {
  const navigate = useNavigate()
  const ref = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  useHotkeys([['mod+K', () => ref.current?.focus()]])
  return (
    <Select
      ref={ref}
      className="page-search"
      visibleFrom="sm"
      w={{ base: 352, md: 462, lg: 528 }}
      radius="xl"
      searchable
      selectFirstOptionOnChange
      value={null}
      searchValue={search}
      onSearchChange={setSearch}
      onChange={(path) => { if (path) { navigate(path); setSearch(''); ref.current?.blur() } }}
      data={[HOME, ...PAGES].map((m) => ({ value: m.path, label: m.label }))}
      filter={menuFilter}
      nothingFoundMessage="Sayfa bulunamadı"
      placeholder="Sayfa ara"
      aria-label="Sayfa ara"
      leftSection={<IconSearch size={16} />}
      rightSection={<Kbd size="xs">Ctrl K</Kbd>}
      rightSectionWidth={64}
      rightSectionPointerEvents="none"
    />
  )
}

// Tema değişimi, basılan düğmenin merkezinden büyüyen bir daire olarak açılır (View Transitions API).
// Desteklemeyen tarayıcıda veya "azaltılmış hareket" tercihinde anında değişir.
function switchScheme(change: () => void, origin: Element) {
  const apply = () => flushSync(change)
  if (!('startViewTransition' in document) || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply()
  const r = origin.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  document.startViewTransition(apply).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
      { duration: 620, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' },
    )
  })
}

const SCHEMES = [
  { value: 'light', label: 'Açık tema', icon: IconSun },
  { value: 'dark', label: 'Koyu tema', icon: IconMoon },
] as const

function ThemeSwitch({ expanded }: { expanded: boolean }) {
  const { setColorScheme } = useMantineColorScheme()
  const current = useComputedColorScheme('light')
  return (
    <>
      {SCHEMES.map(({ value, label, icon: Icon }) => (
        <Tooltip key={value} label={label} position="right" disabled={expanded}>
          <UnstyledButton
            className="rail-link theme-btn"
            data-active={current === value || undefined}
            aria-pressed={current === value}
            onClick={(e: MouseEvent<HTMLButtonElement>) => {
              if (current !== value) switchScheme(() => setColorScheme(value), e.currentTarget)
            }}
          >
            <Icon size={20} stroke={1.7} />
            <span>{label}</span>
          </UnstyledButton>
        </Tooltip>
      ))}
    </>
  )
}

// Dar halde etiketler `.rail-link` içinde kırpılır; genişleyince görünür (ad, ekran okuyucuya her zaman açık).
function RailLink({ page: { path, label, icon: Icon }, expanded, count = 0, onClick }: {
  page: typeof HOME; expanded: boolean; count?: number; onClick?: () => void
}) {
  return (
    <Tooltip label={label} position="right" disabled={expanded}>
      <RouterLink to={path} end={path === '/'} className="rail-link" onClick={onClick}>
        <Icon size={20} stroke={1.7} />
        <span>{label}</span>
        {count > 0 && <span className="rail-count">{count}</span>}
      </RouterLink>
    </Tooltip>
  )
}

function NavRail({ expanded }: { expanded: boolean }) {
  return (
    <nav className="app-rail app-rail-main" aria-label="Ana menü">
      <RailLink page={HOME} expanded={expanded} />
      {SECTIONS.map(({ title, pages }) => (
        <div key={title} className="rail-group" role="group" aria-label={title}>
          <span className="rail-title" aria-hidden><span>{title}</span></span>
          {pages.map((p) => <RailLink key={p.path} page={p} expanded={expanded} />)}
        </div>
      ))}
    </nav>
  )
}

// Az kullanılan sayfalar: menünün sağına açılan küçük pencere. Kritik uyarı sayısı kapalıyken de düğmede görünür.
function NavMore({ expanded }: { expanded: boolean }) {
  const { pathname } = useLocation()
  const [opened, setOpened] = useState(false)
  const critical = useAlertSummary().data?.critical ?? 0
  return (
    <Popover opened={opened} onChange={setOpened} position="right-end" offset={18} width={208} radius="md" shadow="md" trapFocus returnFocus>
      <Tooltip label="Dahası" position="right" disabled={expanded || opened}>
        <Popover.Target>
          <UnstyledButton
            className="rail-link"
            aria-current={MORE.some((p) => p.path === pathname) || undefined}
            data-open={opened || undefined}
            onClick={() => setOpened((o) => !o)}
          >
            <IconDotsCircleHorizontal size={20} stroke={1.7} />
            <span>Dahası</span>
            {critical > 0 && <span className="rail-count">{critical}</span>}
            <IconChevronRight className="rail-chevron" size={16} stroke={1.7} />
          </UnstyledButton>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown className="rail-more">
        <nav className="app-rail" aria-label="Dahası">
          {MORE.map((p) => (
            <RailLink key={p.path} page={p} expanded count={p.path === '/uyarilar' ? critical : 0} onClick={() => setOpened(false)} />
          ))}
        </nav>
      </Popover.Dropdown>
    </Popover>
  )
}

// Kenar çubuğunun tepesi: işaret + ad, sağ köşede daraltma düğmesi. Dar halde yalnızca düğme kalır.
function NavHead({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const label = expanded ? 'Menüyü daralt' : 'Menüyü genişlet'
  return (
    <div className="app-nav-head">
      <RouterLink to="/" className="app-brand" aria-label="Lot İzlenebilirlik: Dashboard">
        <span className="app-brand-mark"><IconMeat size={16} stroke={1.8} /></span>
        Lot İzlenebilirlik
      </RouterLink>
      <Tooltip label={label} position="right">
        <ActionIcon className="app-nav-toggle" size={36} aria-label={label} aria-expanded={expanded} onClick={onToggle}>
          {expanded ? <IconLayoutSidebarLeftCollapse size={20} /> : <IconLayoutSidebarLeftExpand size={20} />}
        </ActionIcon>
      </Tooltip>
    </div>
  )
}

export default function App() {
  const location = useLocation()
  // Menü genişliği tarayıcıda hatırlanır; ilk çizimde okunur ki açılışta daralıp genişleme animasyonu olmasın.
  const [navExpanded, setNavExpanded] = useLocalStorage({
    key: 'lot-nav-expanded', defaultValue: false, getInitialValueInEffect: false,
  })
  return (
    // layout alt: siyah kenar çubuğu tam boy, üst çubuk yalnızca içerik alanının üstünde.
    // breakpoint 0: dar ikon rayı mobilde de açık kalır (hamburger menü yok). 72 = 48 satır + 2×12 iç boşluk.
    <AppShell layout="alt" header={{ height: 64 }} navbar={{ width: navExpanded ? 232 : 72, breakpoint: 0 }} padding="lg" withBorder={false}>
      <AppShell.Navbar className="app-nav" data-collapsed={!navExpanded || undefined}>
        <NavHead expanded={navExpanded} onToggle={() => setNavExpanded((v) => !v)} />
        <NavRail expanded={navExpanded} />
        <div className="app-rail app-rail-foot">
          <NavMore expanded={navExpanded} />
          <ThemeSwitch expanded={navExpanded} />
        </div>
      </AppShell.Navbar>
      <AppShell.Header className="app-header" px="lg">
        {/* Üç sütun: arama, yan sütunların genişliğinden bağımsız olarak tam ortada kalır. */}
        <div className="app-bar">
          <span />
          <div>
            <PageSearch />
          </div>
          <Group gap="lg" wrap="nowrap" justify="flex-end">
            <ApiStatus />
            <AlertsBell />
          </Group>
        </div>
      </AppShell.Header>
      <AppShell.Main>
        {/* Yol değişince sayfa sıfırdan kurulur; aynı detay sayfasında başka kayda geçilince eski form durumu kalmaz. */}
        <div key={location.pathname}>
          <Routes>
            <Route path="/" element={<Dashboard pages={PAGES} />} />
            <Route path="/uyarilar" element={<AnomalyAlertsPage />} />
            <Route path="/urunler" element={<Products />} />
            {/* key: Lotlar açıkken asistanın süzgeçli bağlantısına basılınca süzgeç uygulansın. */}
            <Route path="/lotlar" element={<Lots key={location.key} />} />
            <Route path="/lotlar/no/:lotNo" element={<LotDetail />} />
            <Route path="/lotlar/:id" element={<LotDetail />} />
            <Route path="/stok-hareketleri" element={<StockMovements />} />
            <Route path="/yeniden-isleme" element={<Reprocess />} />
            <Route path="/alislar" element={<Purchases />} />
            <Route path="/alislar/:id" element={<PurchaseReceiptDetail />} />
            <Route path="/hayvan-girisi" element={<AnimalIntakes />} />
            <Route path="/hayvan-girisi/:id" element={<AnimalIntakeDetail />} />
            <Route path="/fatura-okuma" element={<InvoiceImports />} />
            <Route path="/fatura-okuma/:id" element={<InvoiceImportDetail />} />
            <Route path="/tahminler" element={<Predictions />} />
            <Route path="/dis-uretim" element={<ProductionOrders />} />
            <Route path="/dis-uretim/:id" element={<ProductionOrderDetail />} />
            <Route path="/parcalama" element={<CuttingOrders />} />
            <Route path="/parcalama/receteler" element={<CuttingRecipes />} />
            <Route path="/parcalama/:id" element={<CuttingOrderDetail />} />
            <Route path="/satis-sevkiyat" element={<SalesOrders />} />
            <Route path="/satis-sevkiyat/:id" element={<SalesOrderDetail />} />
            <Route path="/izlenebilirlik" element={<Traceability />} />
            <Route path="/geri-cagirma" element={<Recalls />} />
            <Route path="/geri-cagirma/:id" element={<RecallDetail />} />
            <Route path="/raporlar" element={<Reports />} />
            <Route path="/ayarlar" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </div>
      </AppShell.Main>
      {!location.state?.noHerd && <RouteHerd key={location.pathname} />}
      <BusyHerd />
      <ChatPanel />
    </AppShell>
  )
}
