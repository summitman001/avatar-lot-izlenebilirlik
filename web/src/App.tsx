import {
  ActionIcon, AppShell, Group, Indicator, Kbd, Menu, Popover, Select, Text, Tooltip, UnstyledButton,
  useComputedColorScheme, useMantineColorScheme, type ComboboxItem, type OptionsFilter,
} from '@mantine/core'
import { useHotkeys, useLocalStorage } from '@mantine/hooks'
import {
  IconAlertTriangle, IconArrowBackUp, IconArrowsExchange, IconBell, IconBox, IconBuildingFactory2, IconChartLine, IconCheck, IconChevronDown, IconChevronRight, IconDotsCircleHorizontal, IconFileInvoice,
  IconLayoutDashboard, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconMeat, IconMoon, IconRoute, IconScale, IconSearch, IconShoppingCart, IconStack2,
  IconRecycle, IconReportAnalytics, IconSettings, IconSun, IconTruckDelivery, IconWorld,
} from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { NavLink as RouterLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { apiGet, type AnomalyAlertSummary } from './lib/api'
import { LANGUAGES, useI18n } from './lib/i18n'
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

function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n()
  const active = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0]
  return (
    <Menu position="bottom-end" radius="md" shadow="md" width={180} withinPortal>
      <Menu.Target>
        <UnstyledButton
          className="lang-btn"
          aria-haspopup="menu"
          aria-label={`${t('Dil')}: ${active.native}`}
        >
          <IconWorld size={17} stroke={1.8} aria-hidden />
          <span className="lang-code">{active.short}</span>
          <Text span size="sm" fw={500} visibleFrom="md" lang={active.code}>{active.native}</Text>
          <IconChevronDown size={14} stroke={1.8} aria-hidden />
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown aria-label={t('Dil seçin')}>
        {LANGUAGES.map((opt) => {
          const checked = opt.code === lang
          return (
            <Menu.Item
              key={opt.code}
              role="menuitemradio"
              aria-checked={checked}
              onClick={() => setLang(opt.code)}
              leftSection={<span className="lang-item-code">{opt.short}</span>}
              rightSection={checked ? <IconCheck size={15} stroke={2.2} aria-hidden /> : null}
            >
              <span lang={opt.code}>{opt.native}</span>
            </Menu.Item>
          )
        })}
      </Menu.Dropdown>
    </Menu>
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
  const { t } = useI18n()
  const critical = useAlertSummary().data?.critical ?? 0
  return (
    <Tooltip label={critical ? t('{n} kritik uyarı', { n: critical }) : t('Uyarılar')}>
      <Indicator label={critical} size={18} color="red" offset={4} disabled={!critical}>
        <ActionIcon component={RouterLink} to="/uyarilar" size={36} aria-label={t('Uyarılar')}>
          <IconBell size={18} />
        </ActionIcon>
      </Indicator>
    </Tooltip>
  )
}

// Yerel duyarlı küçük harf: Türkçe "izl" aramasının "İzlenebilirlik"i bulması için.
function PageSearch() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const ref = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  useHotkeys([['mod+K', () => ref.current?.focus()]])
  const menuFilter: OptionsFilter = ({ options, search: q }) => {
    const needle = q.trim().toLocaleLowerCase(locale)
    return (options as ComboboxItem[]).filter((o) => o.label.toLocaleLowerCase(locale).includes(needle))
  }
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
      data={[HOME, ...PAGES].map((m) => ({ value: m.path, label: t(m.label) }))}
      filter={menuFilter}
      nothingFoundMessage={t('Sayfa bulunamadı')}
      placeholder={t('Sayfa ara')}
      aria-label={t('Sayfa ara')}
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
  const { t } = useI18n()
  const { setColorScheme } = useMantineColorScheme()
  const current = useComputedColorScheme('light')
  return (
    <>
      {SCHEMES.map(({ value, label, icon: Icon }) => (
        <Tooltip key={value} label={t(label)} position="right" disabled={expanded}>
          <UnstyledButton
            className="rail-link theme-btn"
            data-active={current === value || undefined}
            aria-pressed={current === value}
            onClick={(e: MouseEvent<HTMLButtonElement>) => {
              if (current !== value) switchScheme(() => setColorScheme(value), e.currentTarget)
            }}
          >
            <Icon size={20} stroke={1.7} />
            <span>{t(label)}</span>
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
  const { t } = useI18n()
  return (
    <Tooltip label={t(label)} position="right" disabled={expanded}>
      <RouterLink to={path} end={path === '/'} className="rail-link" onClick={onClick}>
        <Icon size={20} stroke={1.7} />
        <span>{t(label)}</span>
        {count > 0 && <span className="rail-count">{count}</span>}
      </RouterLink>
    </Tooltip>
  )
}

function NavRail({ expanded }: { expanded: boolean }) {
  const { t } = useI18n()
  return (
    <nav className="app-rail app-rail-main" aria-label={t('Ana menü')}>
      <RailLink page={HOME} expanded={expanded} />
      {SECTIONS.map(({ title, pages }) => (
        <div key={title} className="rail-group" role="group" aria-label={t(title)}>
          <span className="rail-title" aria-hidden><span>{t(title)}</span></span>
          {pages.map((p) => <RailLink key={p.path} page={p} expanded={expanded} />)}
        </div>
      ))}
    </nav>
  )
}

// Az kullanılan sayfalar: menünün sağına açılan küçük pencere. Kritik uyarı sayısı kapalıyken de düğmede görünür.
function NavMore({ expanded }: { expanded: boolean }) {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const [opened, setOpened] = useState(false)
  const critical = useAlertSummary().data?.critical ?? 0
  return (
    <Popover opened={opened} onChange={setOpened} position="right-end" offset={18} width={208} radius="md" shadow="md" trapFocus returnFocus>
      <Tooltip label={t('Dahası')} position="right" disabled={expanded || opened}>
        <Popover.Target>
          <UnstyledButton
            className="rail-link"
            aria-current={MORE.some((p) => p.path === pathname) || undefined}
            data-open={opened || undefined}
            onClick={() => setOpened((o) => !o)}
          >
            <IconDotsCircleHorizontal size={20} stroke={1.7} />
            <span>{t('Dahası')}</span>
            {critical > 0 && <span className="rail-count">{critical}</span>}
            <IconChevronRight className="rail-chevron" size={16} stroke={1.7} />
          </UnstyledButton>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown className="rail-more">
        <nav className="app-rail" aria-label={t('Dahası')}>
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
  const { t } = useI18n()
  const label = t(expanded ? 'Menüyü daralt' : 'Menüyü genişlet')
  return (
    <div className="app-nav-head">
      <RouterLink to="/" className="app-brand" aria-label={`${t('Lot İzlenebilirlik')}: ${t('Dashboard')}`}>
        <span className="app-brand-mark"><IconMeat size={16} stroke={1.8} /></span>
        {t('Lot İzlenebilirlik')}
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
          <Group gap="sm" wrap="nowrap" justify="flex-end">
            <LanguageSwitcher />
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
