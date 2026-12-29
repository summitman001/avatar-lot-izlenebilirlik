// Sayfa rehberleri için gerçek web paneli düzenini 2 perdeli (İşlem → Sonuç) olarak
// canlandıran bileşenler. Her animasyon 1 kez oynar (guide-panel.css --pa-slow: 2 ile yarı hızda) ve son halinde durur.
import {
  IconAlertTriangle, IconArrowBackUp, IconArrowsExchange, IconBell, IconBox, IconBuildingFactory2,
  IconCheck, IconDownload, IconFileInvoice, IconInfoCircle, IconLayoutDashboard, IconMeat,
  IconPointerFilled, IconRecycle, IconRoute, IconScale, IconSearch,
  IconShoppingCart, IconStack2, IconTruckDelivery, type TablerIcon,
} from '@tabler/icons-react'
import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { getLang } from '../lib/i18n'
import './guide-panel.css'

export type PanelTone = 'green' | 'gold' | 'red' | 'gray'

const at = (ms: number) => ({ '--at': `${ms}ms` }) as CSSProperties

const RAIL_ICONS: { key: string; icon: TablerIcon }[] = [
  { key: 'home', icon: IconLayoutDashboard },
  { key: 'lots', icon: IconStack2 },
  { key: 'purchases', icon: IconTruckDelivery },
  { key: 'production', icon: IconBuildingFactory2 },
  { key: 'cutting', icon: IconMeat },
  { key: 'sales', icon: IconShoppingCart },
  { key: 'trace', icon: IconRoute },
]

export type RailKey = 'home' | 'lots' | 'purchases' | 'production' | 'cutting' | 'sales' | 'trace'

// İki perdeli sahne: 1. perde işlemi, 2. perde ise kaydet/onayla sonrası açılan gerçek ekranı gösterir.
export function PanelSequence({ swapMs = 2750, act1, act2 }: {
  swapMs?: number
  act1: ReactNode
  act2: ReactNode
}) {
  return (
    <div className="intro-art art-panel-seq" style={{ '--swap': `${swapMs}ms` } as CSSProperties} aria-hidden>
      <div className="pa-act-1">{act1}</div>
      <div className="pa-act-2">{act2}</div>
    </div>
  )
}

const Cursor = ({ ms }: { ms: number }) => (
  <>
    <span className="pa-pulse" style={at(ms)} />
    <IconPointerFilled className="pa-cursor" size={16} style={at(ms)} />
  </>
)

interface ShellProps {
  embedded?: boolean
  route?: string
  routeTone?: PanelTone
  rail?: RailKey
  eyebrow?: string
  title: string
  badges?: { label: string; tone?: PanelTone; filled?: boolean }[]
  secondaryBtn?: string
  primaryBtn?: string
  primaryTone?: 'red' | 'green'
  primaryHit?: number
  secondaryHit?: number
  topSearch?: string
  topSearchAt?: number
  bellCount?: number
  children: ReactNode
}

function PanelShell({
  embedded,
  route,
  routeTone,
  rail = 'home',
  eyebrow,
  title,
  badges,
  secondaryBtn,
  primaryBtn,
  primaryTone,
  primaryHit,
  secondaryHit,
  topSearch,
  topSearchAt,
  bellCount = 1,
  children,
}: ShellProps) {
  const inner = (
    <div className="pa-shell">
      <aside className="pa-rail">
        <span className="pa-brand"><IconMeat size={13} stroke={2} /></span>
        {RAIL_ICONS.map(({ key, icon: Icon }, i) => (
          <Fragment key={key}>
            {(i === 1 || i === 4) && <span className="pa-nav-sep" />}
            <span className="pa-nav-icon" data-active={rail === key || undefined}>
              <Icon size={14} stroke={1.8} />
            </span>
          </Fragment>
        ))}
      </aside>
      <div className="pa-body">
        <header className="pa-top">
          {route ? (
            <span className="pa-route" data-tone={routeTone}>{route}</span>
          ) : <span />}
          <div className="pa-top-search" data-typing={topSearch ? '' : undefined}>
            <IconSearch size={10} />
            <span className="pa-top-search-val">
              {topSearch ? <span className="pa-type" style={at(topSearchAt ?? 420)}>{topSearch}</span> : 'Sayfa ara'}
            </span>
            <span className="pa-kbd">Ctrl K</span>
          </div>
          <div className="pa-top-right">
            <span className="pa-bell">
              <IconBell size={13} />
              {bellCount > 0 && <span className="pa-bell-dot">{bellCount}</span>}
            </span>
            <span className="pa-lang">{getLang().toUpperCase()}</span>
          </div>
        </header>
        <div className="pa-main">
          <div className="pa-header">
            <div className="pa-header-left">
              {eyebrow && <div className="pa-eyebrow">{eyebrow}</div>}
              <div className="pa-title-row">
                <span className="pa-info"><IconInfoCircle size={10} stroke={2} /></span>
                <h4 className="pa-title">{title}</h4>
                {badges && badges.length > 0 && (
                  <span className="pa-badges">
                    {badges.map((b) => (
                      <span key={b.label} className="pa-pill" data-tone={b.tone} data-filled={b.filled || undefined}>
                        {b.label}
                      </span>
                    ))}
                  </span>
                )}
              </div>
            </div>
            {(secondaryBtn || primaryBtn) && (
              <div className="pa-actions">
                {secondaryBtn && (
                  <span className={`pa-btn${secondaryHit != null ? ' pa-press' : ''}`} style={secondaryHit != null ? at(secondaryHit) : undefined}>
                    {secondaryBtn}
                    {secondaryHit != null && <Cursor ms={secondaryHit} />}
                  </span>
                )}
                {primaryBtn && (
                  <span
                    className={`pa-btn${primaryHit != null ? ' pa-press' : ''}`}
                    data-primary=""
                    data-tone={primaryTone}
                    style={primaryHit != null ? at(primaryHit) : undefined}
                  >
                    {primaryBtn}
                    {primaryHit != null && <Cursor ms={primaryHit} />}
                  </span>
                )}
              </div>
            )}
          </div>
          {children}
        </div>
      </div>
    </div>
  )
  if (embedded) return inner
  return <div className="intro-art art-panel" aria-hidden>{inner}</div>
}

// 1. Genel Bakış: Ctrl K aramasından Parçalama sayfasına geçiş.
const DASH_TILES: { label: string; icon: TablerIcon; hot?: boolean }[] = [
  { label: 'Ürünler', icon: IconBox },
  { label: 'Fatura Okuma', icon: IconFileInvoice },
  { label: 'Alışlar', icon: IconTruckDelivery },
  { label: 'Dış Üretim', icon: IconBuildingFactory2 },
  { label: 'Hayvan Alımı', icon: IconScale },
  { label: 'Parçalama', icon: IconMeat, hot: true },
  { label: 'Yeniden İşleme', icon: IconRecycle },
  { label: 'Satış/Sevkiyat', icon: IconShoppingCart },
  { label: 'Lotlar', icon: IconStack2 },
  { label: 'Stok Hareketleri', icon: IconArrowsExchange },
  { label: 'İzlenebilirlik', icon: IconRoute },
  { label: 'Geri Çağırma', icon: IconArrowBackUp },
]

export function PanelDashboard() {
  return (
    <PanelSequence
      swapMs={1850}
      act1={
        <PanelShell embedded route="/" rail="home" title="Genel Bakış" topSearch="Parçalama" topSearchAt={380}>
          <div className="pa-dropdown" style={at(880)}>
            <div className="pa-dropdown-item">
              <span>Parçalama</span>
              <span className="pa-kbd">Enter</span>
              <Cursor ms={1050} />
            </div>
          </div>
          <div className="pa-dash-grid">
            {DASH_TILES.map(({ label, icon: Icon, hot }, i) => (
              <div key={label} className={`pa-tile pa-in${hot ? ' pa-press' : ''}`} data-hot={hot || undefined} style={at(60 + i * 25)}>
                <Icon className="pa-tile-icon" size={17} stroke={1.3} />
                <span>{label}</span>
              </div>
            ))}
          </div>
        </PanelShell>
      }
      act2={
        <PanelTableAction
          embedded
          baseDelay={1950}
          route="→ /parcalama"
          routeTone="green"
          rail="cutting"
          eyebrow="Karkası parçalara ayır, maliyeti parçalara dağıt"
          title="Parçalama"
          secondaryBtn="Reçeteler"
          primaryBtn="+ Yeni Emir"
          columns={[
            { label: 'Emir No', width: '22%' },
            { label: 'Giriş Lotu', width: '22%' },
            { label: 'Giriş (kg)', right: true, width: '14%' },
            { label: 'Durum', width: '20%' },
            { label: 'Dağıtım', width: '22%' },
          ]}
          rows={[
            { cells: [{ text: 'CUT-2026-001', link: true }, { text: 'KZ-2026-001', link: true }, { text: '25,000', right: true }, { text: 'Kapandı', status: 'green' }, { text: 'Satış değeri' }], isNew: true },
            { cells: [{ text: 'CUT-2026-002', link: true }, { text: 'KZ-2026-002', link: true }, { text: '22,000', right: true }, { text: 'Taslak', status: 'gold' }, { text: 'Miktar' }] },
            { cells: [{ text: 'CUT-2026-003', link: true }, { text: 'KZ-2026-003', link: true }, { text: '22,000', right: true }, { text: 'Denge tutmuyor', status: 'red' }, { text: 'Miktar' }], alert: true },
          ]}
          toast={{ text: 'Parçalama sayfası açıldı', tone: 'green', atMs: 420 }}
        />
      }
    />
  )
}

// 2. Liste/Tablo + filtre çipleri + opsiyonel özet kartları + opsiyonel modal + bildirim.
export interface PanelChip { label: string; count?: string; dot?: PanelTone; active?: boolean; hit?: number }
export interface PanelStat { label: string; value: string; tone?: PanelTone }
export interface PanelCell {
  text?: string
  prevText?: string
  link?: boolean
  right?: boolean
  tone?: PanelTone
  status?: PanelTone
  action?: string
  actionTone?: PanelTone
  actionHit?: number
}

export interface PanelTableActionProps {
  embedded?: boolean
  baseDelay?: number
  route?: string
  routeTone?: PanelTone
  bellCount?: number
  rail?: RailKey
  eyebrow?: string
  title: string
  badges?: { label: string; tone?: PanelTone; filled?: boolean }[]
  secondaryBtn?: string
  primaryBtn?: string
  primaryTone?: 'red' | 'green'
  primaryHit?: number
  chips?: PanelChip[]
  search?: string
  searchAt?: number
  stats?: PanelStat[]
  columns: { label: string; right?: boolean; width?: string }[]
  rows: { cells: PanelCell[]; hot?: boolean; alert?: boolean; dim?: boolean; isNew?: boolean; hit?: number }[]
  modal?: {
    atMs: number
    title: string
    sub?: string
    fields: [label: string, value: string][]
    single?: boolean
    submit: string
    submitTone?: 'red' | 'green'
    submitHit?: number
  }
  toast?: { text: string; tone?: 'green' | 'red'; atMs: number }
}

const renderCellContent = (cell: PanelCell) => {
  if (cell.action) {
    return (
      <span
        className={`pa-btn${cell.actionHit != null ? ' pa-press' : ''}`}
        data-sm=""
        data-subtle=""
        data-tone={cell.actionTone}
        style={cell.actionHit != null ? at(cell.actionHit) : undefined}
      >
        {cell.action}
        {cell.actionHit != null && <Cursor ms={cell.actionHit} />}
      </span>
    )
  }
  if (cell.status) {
    return <span className="pa-status" data-tone={cell.status}>{cell.text}</span>
  }
  if (cell.prevText) {
    return (
      <span className="pa-diff">
        <s className="pa-prev">{cell.prevText}</s>
        <span>→</span>
        <span className={cell.tone ? `pa-cell-${cell.tone}` : undefined}>{cell.text}</span>
      </span>
    )
  }
  return (
    <span className={cell.link ? 'pa-link' : cell.tone ? `pa-cell-${cell.tone}` : undefined}>
      {cell.text}
    </span>
  )
}

export function PanelTableAction({
  embedded, baseDelay = 0, route, routeTone, bellCount,
  rail, eyebrow, title, badges, secondaryBtn, primaryBtn, primaryTone, primaryHit,
  chips, search, searchAt, stats, columns, rows, modal, toast,
}: PanelTableActionProps) {
  const d = (ms: number) => baseDelay + ms
  return (
    <PanelShell
      embedded={embedded}
      route={route}
      routeTone={routeTone}
      bellCount={bellCount}
      rail={rail}
      eyebrow={eyebrow}
      title={title}
      badges={badges}
      secondaryBtn={secondaryBtn}
      primaryBtn={primaryBtn}
      primaryTone={primaryTone}
      primaryHit={primaryHit != null ? d(primaryHit) : undefined}
    >
      {stats && stats.length > 0 && (
        <div className="pa-stats">
          {stats.map((s, i) => (
            <div key={s.label} className="pa-stat pa-in" data-tone={s.tone} style={at(d(100 + i * 90))}>
              <div className="pa-stat-label">{s.label}</div>
              <div className="pa-stat-val" data-tone={s.tone}>{s.value}</div>
            </div>
          ))}
        </div>
      )}
      {(chips || search) && (
        <div className="pa-filters">
          <div className="pa-chips">
            {chips?.map((c) => (
              <span
                key={c.label}
                className={`pa-chip${c.hit != null ? ' pa-press' : ''}`}
                data-active={c.active || undefined}
                style={c.hit != null ? at(d(c.hit)) : undefined}
              >
                {c.dot && <i className="pa-chip-dot" data-tone={c.dot} />}
                {c.label}
                {c.count != null && <span className="pa-chip-cnt">{c.count}</span>}
                {c.hit != null && <Cursor ms={d(c.hit)} />}
              </span>
            ))}
          </div>
          {search && (
            <span className="pa-search">
              <IconSearch size={9} />
              <span className="pa-search-text pa-type" style={at(d(searchAt ?? 480))}>{search}</span>
            </span>
          )}
        </div>
      )}
      <div className="pa-table-card">
        <table className="pa-table">
          <thead>
            <tr>
              {columns.map((col, i) => (
                <th key={i} data-right={col.right || undefined} style={col.width ? { width: col.width } : undefined}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr
                key={ri}
                className={`pa-row-in${r.isNew ? ' pa-row-new' : ''}`}
                data-hot={r.hot || undefined}
                data-alert={r.alert || undefined}
                data-dim={r.dim || undefined}
                style={at(d(120 + ri * 75))}
              >
                {r.cells.map((cell, ci) => (
                  <td key={ci} data-right={cell.right || undefined}>
                    {renderCellContent(cell.actionHit != null ? { ...cell, actionHit: d(cell.actionHit) } : cell)}
                    {ci === r.cells.length - 1 && r.hit != null && <Cursor ms={d(r.hit)} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modal && (
        <div className="pa-modal-wrap" style={at(d(modal.atMs))}>
          <div className="pa-modal" style={at(d(modal.atMs + 40))}>
            <h5 className="pa-modal-title">{modal.title}</h5>
            {modal.sub && <p className="pa-modal-sub">{modal.sub}</p>}
            <div className="pa-form-grid" data-single={modal.single || undefined}>
              {modal.fields.map(([label, val], i) => (
                <div key={label}>
                  <span className="pa-field-label">{label}</span>
                  <div className="pa-input">
                    <span className="pa-input-val pa-type" style={at(d(modal.atMs + 180 + i * 150))}>{val}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="pa-modal-foot">
              <span className="pa-btn" data-sm="">Vazgeç</span>
              <span
                className="pa-btn pa-press"
                data-sm=""
                data-primary=""
                data-tone={modal.submitTone}
                style={at(d(modal.submitHit ?? modal.atMs + 260 + modal.fields.length * 150))}
              >
                {modal.submit}
                <Cursor ms={d(modal.submitHit ?? modal.atMs + 260 + modal.fields.length * 150)} />
              </span>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="pa-toast" data-tone={toast.tone} style={at(d(toast.atMs))}>
          <IconCheck size={12} stroke={2.4} />
          {toast.text}
        </div>
      )}
    </PanelShell>
  )
}

// 3. Ayrıntı sayfası: özet kartları + tablo + opsiyonel modal/toast.
export interface PanelDetailProps {
  embedded?: boolean
  baseDelay?: number
  route?: string
  routeTone?: PanelTone
  bellCount?: number
  rail?: RailKey
  eyebrow: string
  title: string
  badges?: { label: string; tone?: PanelTone; filled?: boolean }[]
  secondaryBtn?: string
  primaryBtn?: string
  primaryTone?: 'red' | 'green'
  primaryHit?: number
  leftTitle: string
  leftItems: [label: string, value: string, tone?: PanelTone][]
  rightTitle: string
  rightItems: [label: string, value: string, tone?: PanelTone][]
  columns: { label: string; right?: boolean; width?: string }[]
  rows: { cells: PanelCell[]; alert?: boolean; hot?: boolean; isNew?: boolean }[]
  modal?: PanelTableActionProps['modal']
  toast?: PanelTableActionProps['toast']
}

export function PanelDetailCards({
  embedded, baseDelay = 0, route, routeTone, bellCount,
  rail, eyebrow, title, badges, secondaryBtn, primaryBtn, primaryTone, primaryHit,
  leftTitle, leftItems, rightTitle, rightItems, columns, rows, modal, toast,
}: PanelDetailProps) {
  const d = (ms: number) => baseDelay + ms
  return (
    <PanelShell
      embedded={embedded}
      route={route}
      routeTone={routeTone}
      bellCount={bellCount}
      rail={rail}
      eyebrow={eyebrow}
      title={title}
      badges={badges}
      secondaryBtn={secondaryBtn}
      primaryBtn={primaryBtn}
      primaryTone={primaryTone}
      primaryHit={primaryHit != null ? d(primaryHit) : undefined}
    >
      <div className="pa-cards-2">
        <div className="pa-card pa-in" style={at(d(100))}>
          <div className="pa-card-title">{leftTitle}</div>
          {leftItems.map(([l, v, tone]) => (
            <div key={l} className="pa-kv">
              <span>{l}</span>
              <b className={tone ? `pa-cell-${tone}` : undefined}>{v}</b>
            </div>
          ))}
        </div>
        <div className="pa-card pa-in" style={at(d(200))}>
          <div className="pa-card-title">{rightTitle}</div>
          {rightItems.map(([l, v, tone]) => (
            <div key={l} className="pa-kv">
              <span>{l}</span>
              <b className={tone ? `pa-cell-${tone}` : undefined}>{v}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="pa-table-card">
        <table className="pa-table">
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={i} data-right={c.right || undefined} style={c.width ? { width: c.width } : undefined}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr
                key={ri}
                className={`pa-row-in${r.isNew ? ' pa-row-new' : ''}`}
                data-alert={r.alert || undefined}
                data-hot={r.hot || undefined}
                style={at(d(260 + ri * 85))}
              >
                {r.cells.map((cell, ci) => (
                  <td key={ci} data-right={cell.right || undefined}>
                    {renderCellContent(cell.actionHit != null ? { ...cell, actionHit: d(cell.actionHit) } : cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modal && (
        <div className="pa-modal-wrap" style={at(d(modal.atMs))}>
          <div className="pa-modal" style={at(d(modal.atMs + 40))}>
            <h5 className="pa-modal-title">{modal.title}</h5>
            {modal.sub && <p className="pa-modal-sub">{modal.sub}</p>}
            <div className="pa-form-grid" data-single={modal.single || undefined}>
              {modal.fields.map(([label, val], i) => (
                <div key={label}>
                  <span className="pa-field-label">{label}</span>
                  <div className="pa-input">
                    <span className="pa-input-val pa-type" style={at(d(modal.atMs + 180 + i * 150))}>{val}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="pa-modal-foot">
              <span className="pa-btn" data-sm="">Vazgeç</span>
              <span
                className="pa-btn pa-press"
                data-sm=""
                data-primary=""
                data-tone={modal.submitTone}
                style={at(d(modal.submitHit ?? modal.atMs + 260 + modal.fields.length * 150))}
              >
                {modal.submit}
                <Cursor ms={d(modal.submitHit ?? modal.atMs + 260 + modal.fields.length * 150)} />
              </span>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="pa-toast" data-tone={toast.tone} style={at(d(toast.atMs))}>
          <IconCheck size={12} stroke={2.4} />
          {toast.text}
        </div>
      )}
    </PanelShell>
  )
}

// 4. Hayvan alım fişi ayrıntısı: Teslim al → Teslim alındı + Parçalama emri oluştur + Lot/Alış bağlantıları.
export function PanelAnimalIntakeView({ embedded, baseDelay = 0, intakeNo = 'HG-2026-014', route, toastText }: {
  embedded?: boolean
  baseDelay?: number
  intakeNo?: string
  route?: string
  toastText?: string
}) {
  const d = (ms: number) => baseDelay + ms
  return (
    <PanelShell
      embedded={embedded}
      route={route ?? `/hayvan-girisi/${intakeNo}`}
      routeTone="green"
      rail="purchases"
      eyebrow="Hayvan Alımı · Kuzu — Yayla Hayvancılık"
      title={intakeNo}
      badges={[{ label: 'Karkas' }, { label: 'Taslak', tone: 'gold' }]}
      secondaryBtn="Yazdır"
      primaryBtn="Teslim al"
    >
      <div className="pa-cards-2" style={{ flex: 1 }}>
        <div className="pa-card pa-in" style={at(d(120))}>
          <div className="pa-card-title">Maliyet Dökümü</div>
          <div className="pa-kv"><span>Karkas ağırlığı</span><b>22,000 kg</b></div>
          <div className="pa-kv"><span>Alış (22 × 11,50 €)</span><b>253,00 €</b></div>
          <div className="pa-kv"><span>Nakliye</span><b>20,00 €</b></div>
          <div className="pa-kv"><span>Toplam maliyet</span><b>273,00 €</b></div>
          <div className="pa-kv"><span>Durum</span><span className="pa-status" data-tone="gold">Stokta değil (Taslak)</span></div>
        </div>
        <div className="pa-card pa-in" style={at(d(240))}>
          <div className="pa-card-title">
            <span>Parçalama Tahmini</span>
            <span className="pa-pill" data-tone="green">+80 € brüt kâr</span>
          </div>
          <div className="pa-bar-list" style={{ marginTop: 2 }}>
            <span>But</span>
            <span className="pa-bar-track"><i className="pa-grow" style={{ ...at(d(380)), width: '92%' }} /></span>
            <b>6,6 kg</b>
            <span>Kol</span>
            <span className="pa-bar-track"><i className="pa-grow" style={{ ...at(d(500)), width: '58%' }} /></span>
            <b>4,0 kg</b>
            <span>Kaburga</span>
            <span className="pa-bar-track"><i className="pa-grow" style={{ ...at(d(620)), width: '38%' }} /></span>
            <b>2,6 kg</b>
            <span>Toplam</span>
            <span className="pa-bar-track"><i className="pa-grow" data-tone="green" style={{ ...at(d(740)), width: '100%' }} /></span>
            <b className="pa-cell-green">353 €</b>
          </div>
        </div>
      </div>
      {toastText && (
        <div className="pa-toast" data-tone="green" style={at(d(520))}>
          <IconCheck size={12} stroke={2.4} />
          {toastText}
        </div>
      )}
    </PanelShell>
  )
}

export function PanelAnimalIntake() {
  return (
    <PanelSequence
      swapMs={2050}
      act1={
        <PanelShell
          embedded
          route="/hayvan-girisi/HG-2026-014"
          rail="purchases"
          eyebrow="Hayvan Alımı · Kuzu — Yayla Hayvancılık"
          title="HG-2026-014"
          badges={[{ label: 'Karkas' }, { label: 'Taslak', tone: 'gold' }]}
          secondaryBtn="Yazdır"
          primaryBtn="Teslim al"
          primaryHit={1200}
        >
          <div className="pa-cards-2" style={{ flex: 1 }}>
            <div className="pa-card pa-in" style={at(120)}>
              <div className="pa-card-title">Maliyet Dökümü</div>
              <div className="pa-kv"><span>Karkas ağırlığı</span><b>22,000 kg</b></div>
              <div className="pa-kv"><span>Alış (22 × 11,50 €)</span><b>253,00 €</b></div>
              <div className="pa-kv"><span>Nakliye</span><b>20,00 €</b></div>
              <div className="pa-kv"><span>Toplam maliyet</span><b>273,00 €</b></div>
            </div>
            <div className="pa-card pa-in" style={at(240)}>
              <div className="pa-card-title">
                <span>Parçalama Tahmini</span>
                <span className="pa-pill" data-tone="green">+80 € brüt kâr</span>
              </div>
              <div className="pa-bar-list" style={{ marginTop: 2 }}>
                <span>But</span>
                <span className="pa-bar-track"><i className="pa-grow" style={{ ...at(380), width: '92%' }} /></span>
                <b>6,6 kg</b>
                <span>Kol</span>
                <span className="pa-bar-track"><i className="pa-grow" style={{ ...at(500), width: '58%' }} /></span>
                <b>4,0 kg</b>
                <span>Toplam</span>
                <span className="pa-bar-track"><i className="pa-grow" data-tone="green" style={{ ...at(640), width: '100%' }} /></span>
                <b className="pa-cell-green">353 €</b>
              </div>
            </div>
          </div>
        </PanelShell>
      }
      act2={
        <PanelDetailCards
          embedded
          baseDelay={2150}
          route="Teslim alındı"
          routeTone="green"
          rail="purchases"
          eyebrow="Hayvan Alımı · Kuzu — Yayla Hayvancılık"
          title="HG-2026-014"
          badges={[{ label: 'Karkas' }, { label: 'Teslim alındı', tone: 'green' }]}
          secondaryBtn="Yazdır"
          primaryBtn="Parçalama emri oluştur"
          leftTitle="Oluşan Bağlantılar"
          leftItems={[
            ['Karkas Lotu', 'KZ-2026-014 (WH-MAIN)', 'green'],
            ['Alış Fişi', 'PR-KZ-014 (otomatik)'],
            ['Toplam Maliyet', '273,00 €'],
          ]}
          rightTitle="Sıradaki Adım"
          rightItems={[
            ['Parçalama', 'Bu karkasla emir açabilirsiniz'],
            ['Beklenen Ciro', '353,00 €'],
            ['Beklenen Kâr', '+80,00 €', 'green'],
          ]}
          columns={[
            { label: 'Lot', width: '28%' },
            { label: 'Depo', width: '22%' },
            { label: 'Ağırlık', right: true, width: '22%' },
            { label: 'Durum', width: '28%' },
          ]}
          rows={[
            { cells: [{ text: 'KZ-2026-014', link: true }, { text: 'WH-MAIN' }, { text: '22,000 kg', right: true }, { text: 'Parçalamaya hazır', status: 'green' }], isNew: true },
          ]}
          toast={{ text: 'Karkas stoğa girdi · KZ-2026-014', tone: 'green', atMs: 420 }}
        />
      }
    />
  )
}

// 5. Fatura OCR onayı: belge düzeltme + Onayla → oluşturulan alış fişine geçiş.
export function PanelOcrReviewView({ embedded, baseDelay = 0, route, fileName = 'fatura-kasim.pdf' }: {
  embedded?: boolean
  baseDelay?: number
  route?: string
  fileName?: string
}) {
  const d = (ms: number) => baseDelay + ms
  return (
    <PanelShell
      embedded={embedded}
      route={route ?? `/fatura-okuma/${fileName}`}
      routeTone="gold"
      rail="purchases"
      eyebrow="Fatura Okuma · OCR önerisi"
      title={fileName}
      badges={[{ label: 'Öneri bekliyor', tone: 'gold' }]}
      secondaryBtn="Belgeyi sil"
      primaryBtn="Onayla ve alış fişi oluştur"
    >
      <div className="pa-ocr-split">
        <div className="pa-doc pa-in" style={at(d(100))}>
          <span className="pa-doc-line" data-head="" />
          <span className="pa-doc-line" data-short="" />
          <span className="pa-doc-line" />
          <span className="pa-doc-line" />
          <span className="pa-doc-line" data-short="" />
          <span className="pa-doc-line" />
          <span className="pa-doc-scan" />
        </div>
        <div className="pa-card pa-in" style={at(d(220))}>
          <div className="pa-card-title">
            <span>Önerilen Alanlar</span>
            <span className="pa-status" data-tone="gold">Genel güven %84</span>
          </div>
          <div className="pa-form-grid">
            <div>
              <span className="pa-field-label">Tedarikçi · %96</span>
              <div className="pa-input" data-ok=""><span className="pa-input-val pa-type" style={at(d(450))}>Yayla Hayvancılık</span></div>
            </div>
            <div>
              <span className="pa-field-label">Fatura No · %94</span>
              <div className="pa-input" data-ok=""><span className="pa-input-val pa-type" style={at(d(580))}>HY-0105</span></div>
            </div>
            <div>
              <span className="pa-field-label">Depo (seçin)</span>
              <div className="pa-input"><span className="pa-input-val pa-type" style={at(d(720))}>Ana Depo</span></div>
            </div>
            <div>
              <span className="pa-field-label">Tutar · %64 (kontrol)</span>
              <div className="pa-input" data-warn=""><span className="pa-input-val pa-type" style={at(d(860))}>970,00 €</span></div>
            </div>
          </div>
          <div className="pa-kv" style={{ marginTop: 4 }}>
            <span>Ürün eşleşmesi</span>
            <b className="pa-cell-green">Dana Eti · 100 kg × 9,70 €</b>
          </div>
        </div>
      </div>
    </PanelShell>
  )
}

export function PanelOcrReview() {
  return (
    <PanelSequence
      swapMs={2650}
      act1={
        <PanelShell
          embedded
          route="/fatura-okuma/fatura-kasim.pdf"
          rail="purchases"
          eyebrow="Fatura Okuma · OCR önerisi"
          title="fatura-kasim.pdf"
          badges={[{ label: 'Öneri bekliyor', tone: 'gold' }]}
          secondaryBtn="Belgeyi sil"
          primaryBtn="Onayla ve alış fişi oluştur"
          primaryHit={1750}
        >
          <div className="pa-ocr-split">
            <div className="pa-doc pa-in" style={at(100)}>
              <span className="pa-doc-line" data-head="" />
              <span className="pa-doc-line" data-short="" />
              <span className="pa-doc-line" />
              <span className="pa-doc-line" />
              <span className="pa-doc-line" data-short="" />
              <span className="pa-doc-line" />
              <span className="pa-doc-scan" />
            </div>
            <div className="pa-card pa-in" style={at(220)}>
              <div className="pa-card-title">
                <span>Önerilen Alanlar</span>
                <span className="pa-status" data-tone="gold">Genel güven %84</span>
              </div>
              <div className="pa-form-grid">
                <div>
                  <span className="pa-field-label">Tedarikçi · %96</span>
                  <div className="pa-input" data-ok=""><span className="pa-input-val pa-type" style={at(480)}>Yayla Hayvancılık</span></div>
                </div>
                <div>
                  <span className="pa-field-label">Depo (seçin)</span>
                  <div className="pa-input"><span className="pa-input-val pa-type" style={at(760)}>Ana Depo</span></div>
                </div>
                <div>
                  <span className="pa-field-label">Tutar · %64 (kontrol)</span>
                  <div className="pa-input" data-warn=""><span className="pa-input-val pa-type" style={at(1040)}>970,00 €</span></div>
                </div>
                <div>
                  <span className="pa-field-label">Fatura No · %94</span>
                  <div className="pa-input" data-ok=""><span className="pa-input-val pa-type" style={at(1260)}>HY-0105</span></div>
                </div>
              </div>
            </div>
          </div>
        </PanelShell>
      }
      act2={
        <PanelDetailCards
          embedded
          baseDelay={2750}
          route="→ /alislar/PR-2026-019"
          routeTone="green"
          rail="purchases"
          eyebrow="Alışlar · Yayla Hayvancılık — fatura-kasim.pdf"
          title="PR-2026-019"
          badges={[{ label: 'Oluşturuldu', tone: 'green' }]}
          leftTitle="Belge Özeti"
          leftItems={[
            ['Fatura No', 'HY-0105'],
            ['Kaynak', 'Fatura Okuma'],
            ['Toplam Tutar', '970,00 €', 'green'],
          ]}
          rightTitle="Stoğa Giren"
          rightItems={[
            ['Oluşan Lot', 'ET-2026-019'],
            ['Depo', 'WH-MAIN (Ana Depo)'],
            ['Miktar', '100,000 kg', 'green'],
          ]}
          columns={[
            { label: 'Lot', width: '26%' },
            { label: 'Ürün', width: '26%' },
            { label: 'Miktar', right: true, width: '22%' },
            { label: 'Tutar', right: true, width: '26%' },
          ]}
          rows={[
            { cells: [{ text: 'ET-2026-019', link: true }, { text: 'Dana Eti' }, { text: '100,000 kg', right: true }, { text: '970,00 €', right: true, tone: 'green' }], isNew: true },
          ]}
          toast={{ text: 'Alış fişi ve lot oluşturuldu', tone: 'green', atMs: 420 }}
        />
      }
    />
  )
}

// 6. Dış üretim siparişi ayrıntısı: Teslim Alındı + Kapat → Kapandı + kesinleşmiş Maliyet Raporu.
const PROD_STEPS = ['Taslak', 'Sevk Edildi', 'Teslim Alındı', 'Kapandı']

export function PanelProductionDetail() {
  return (
    <PanelSequence
      swapMs={2150}
      act1={
        <PanelShell
          embedded
          route="/dis-uretim/URT-2026-045"
          rail="production"
          eyebrow="Dış Üretim · Narin Sucuk 1 kg"
          title="URT-2026-045"
          badges={[{ label: 'Teslim Alındı', tone: 'gold' }]}
          primaryBtn="Kapat"
          primaryHit={1300}
        >
          <div className="pa-stepper">
            {PROD_STEPS.map((label, i) => (
              <Fragment key={label}>
                {i > 0 && <span className="pa-step-line" data-wait={i === 3 || undefined} />}
                <span className="pa-step" data-wait={i === 3 || undefined}>
                  <span className="pa-step-dot">{i < 3 ? <IconCheck size={10} stroke={2.6} /> : '4'}</span>
                  {label}
                </span>
              </Fragment>
            ))}
          </div>
          <div className="pa-cards-2" style={{ flex: 1 }}>
            <div className="pa-card pa-in" style={at(140)}>
              <div className="pa-card-title">Kapanış Kontrolü</div>
              <div className="pa-kv"><span>Teslim alınan adet</span><b>85 adet</b></div>
              <div className="pa-kv"><span>Hizmet Fatura No</span><b className="pa-cell-green">NS-0412 ✓</b></div>
              <div className="pa-kv"><span>Çıktı Lotu</span><b>SUC-2026-045</b></div>
            </div>
            <div className="pa-card pa-in" style={at(280)}>
              <div className="pa-card-title">Ön Maliyet Hesabı</div>
              <div className="pa-kv"><span>Hammaddeler</span><b>1.076,00 €</b></div>
              <div className="pa-kv"><span>Hizmet (85 × 5,50 €)</span><b>467,50 €</b></div>
              <div className="pa-kv"><span>Beklenen EKP</span><b>18,16 €</b></div>
            </div>
          </div>
        </PanelShell>
      }
      act2={
        <PanelShell
          embedded
          route="Kapandı · Kilitli"
          routeTone="green"
          rail="production"
          eyebrow="Dış Üretim · Narin Sucuk 1 kg"
          title="URT-2026-045"
          badges={[{ label: 'Kapandı', filled: true }]}
        >
          <div className="pa-stepper">
            {PROD_STEPS.map((label, i) => (
              <Fragment key={label}>
                {i > 0 && <span className="pa-step-line pa-grow" style={at(2250 + i * 160)} />}
                <span className="pa-step pa-step-in" style={at(2250 + i * 160)}>
                  <span className="pa-step-dot"><IconCheck size={10} stroke={2.6} /></span>
                  {label}
                </span>
              </Fragment>
            ))}
          </div>
          <div className="pa-cards-2" style={{ flex: 1 }}>
            <div className="pa-card pa-in" style={at(2350)}>
              <div className="pa-card-title">Maliyet Raporu (Kesin)</div>
              <div className="pa-kv"><span>Toplam Maliyet</span><b>1.543,50 €</b></div>
              <div className="pa-kv"><span>Üretici / Genel Gider</span><b>Kilitlendi</b></div>
              <div className="pa-kv"><span>EKP (birim)</span><b className="pa-cell-green">18,16 €</b></div>
            </div>
            <div className="pa-card pa-in" style={at(2500)}>
              <div className="pa-card-title">Tahmin vs Gerçek & Kâr</div>
              <div className="pa-kv"><span>ML tahmini / Gerçek</span><b>84,49 / 85 ad</b></div>
              <div className="pa-kv"><span>Ciro (85 × 24,90 €)</span><b>2.116,50 €</b></div>
              <div className="pa-kv"><span>Brüt Kâr / Marj</span><b className="pa-cell-green">573,00 € (%27,07)</b></div>
            </div>
          </div>
          <div className="pa-toast" data-tone="green" style={at(2600)}>
            <IconCheck size={12} stroke={2.4} />
            Maliyet raporu kesinleşti
          </div>
        </PanelShell>
      }
    />
  )
}

// 7. Parçalama emri ayrıntısı: tartı & denge + Kapat → Kapandı + Oluşan 3 parça lotu stoğa girdi.
export function PanelCuttingDetail() {
  return (
    <PanelSequence
      swapMs={2350}
      act1={
        <PanelShell
          embedded
          route="/parcalama/CUT-2026-001"
          rail="cutting"
          eyebrow="Parçalama · Kuzu — KZ-2026-014"
          title="CUT-2026-001"
          badges={[{ label: 'Denge tutuyor', tone: 'green' }]}
          primaryBtn="Kapat"
          primaryHit={1500}
        >
          <div className="pa-balance pa-in" style={at(120)}>
            <div className="pa-kv">
              <span><b>Ağırlık Dengesi</b> · 22,000 / 22,000 kg (fark 0,000 kg)</span>
              <span className="pa-switch"><i />Otomatik fire</span>
            </div>
            <div className="pa-progress">
              <i className="pa-grow" style={{ ...at(480), width: '100%' }} />
            </div>
          </div>
          <div className="pa-table-card">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Parça</th>
                  <th data-right="">Beklenen</th>
                  <th data-right="">Fiili (kg)</th>
                  <th data-right="">Değer (€/kg)</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Kuzu But', '6,600', '6,600', '14,56 €'],
                  ['Kuzu Kol', '3,960', '3,960', '13,65 €'],
                  ['Kuzu Kaburga', '2,640', '2,640', '10,92 €'],
                  ['Fire (otomatik)', '2,640', '2,640', '0,00 €'],
                ].map(([part, exp, act, valCost], i) => (
                  <tr key={part} className="pa-row-in" style={at(220 + i * 90)}>
                    <td><b>{part}</b></td>
                    <td data-right="">{exp}</td>
                    <td data-right=""><span className="pa-type" style={at(400 + i * 110)}>{act}</span></td>
                    <td data-right="" className="pa-cell-green">{valCost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PanelShell>
      }
      act2={
        <PanelDetailCards
          embedded
          baseDelay={2450}
          route="Kapandı · Stok Girişi"
          routeTone="green"
          rail="cutting"
          eyebrow="Parçalama · Kuzu — KZ-2026-014"
          title="CUT-2026-001"
          badges={[{ label: 'Kapandı', filled: true }]}
          leftTitle="Kapanış Özeti"
          leftItems={[
            ['Giriş / Çıktı', '22,000 / 22,000 kg'],
            ['Dağıtım', 'Satış değerine göre'],
            ['Kayıt', 'Ağırlık ve maliyet kilitli'],
          ]}
          rightTitle="Parti Sonucu"
          rightItems={[
            ['Satılabilir kg', '19,360 kg'],
            ['Dağıtılan Toplam', '273,00 €'],
            ['Durum', 'Lotlar aktif', 'green'],
          ]}
          columns={[
            { label: 'Oluşan Lot', width: '32%' },
            { label: 'Parça', width: '24%' },
            { label: 'Miktar', right: true, width: '20%' },
            { label: 'Birim Mal.', right: true, width: '24%' },
          ]}
          rows={[
            { cells: [{ text: 'KUZ-BUT-2026-001', link: true }, { text: 'Kuzu But' }, { text: '6,600 kg', right: true }, { text: '14,56 €/kg', right: true, tone: 'green' }], isNew: true },
            { cells: [{ text: 'KUZ-KOL-2026-001', link: true }, { text: 'Kuzu Kol' }, { text: '3,960 kg', right: true }, { text: '13,65 €/kg', right: true, tone: 'green' }], isNew: true },
            { cells: [{ text: 'KUZ-KBR-2026-001', link: true }, { text: 'Kaburga' }, { text: '2,640 kg', right: true }, { text: '10,92 €/kg', right: true, tone: 'green' }], isNew: true },
          ]}
          toast={{ text: 'Parça lotları stoğa girdi', tone: 'green', atMs: 420 }}
        />
      }
    />
  )
}

// 8. İzlenebilirlik: kırmızı geri çağırma düğmesi → /geri-cagirma/RCL-2026-003 (2 bloke lot, 3 müşteri).
export function PanelTraceability() {
  return (
    <PanelSequence
      swapMs={2200}
      act1={
        <PanelShell
          embedded
          route="/izlenebilirlik"
          rail="trace"
          eyebrow="Bir lotun nereden geldiğini ve nereye gittiğini izle"
          title="İzlenebilirlik"
          secondaryBtn="Aramaya dön"
          primaryBtn="Bu lottan geri çağırma başlat"
          primaryTone="red"
          primaryHit={1350}
        >
          <div className="pa-tree pa-in" style={at(120)}>
            <div className="pa-tree-row">
              <span className="pa-tree-lvl">Kök lot</span>
              <span className="pa-badge" data-active="">ET-2026-001 (100 kg)</span>
              <span style={{ color: 'var(--mantine-color-dimmed)' }}>→ URT-2026-045</span>
            </div>
            <div className="pa-tree-row">
              <span className="pa-tree-lvl">Aşağı (+1)</span>
              <span className="pa-badge pa-step-in" data-tone="red" style={at(420)}>SUC-2026-045 (85 adet)</span>
              <span className="pa-badge pa-step-in" style={at(580)}>Market A: 30 · B: 25 · C: 30</span>
            </div>
          </div>
          <div className="pa-tabs">
            <span className="pa-tab" data-active="">İleri İzleme (2 lot)</span>
            <span className="pa-tab">Geri İzleme (3 tedarikçi)</span>
          </div>
          <div className="pa-table-card">
            <table className="pa-table">
              <thead>
                <tr><th>Müşteri</th><th>Lot</th><th data-right="">Sevk</th><th data-right="">İade</th></tr>
              </thead>
              <tbody>
                {[
                  ['Market A', 'SUC-2026-045', '30,000', '0,000'],
                  ['Market B', 'SUC-2026-045', '25,000', '2,000'],
                  ['Market C', 'SUC-2026-045', '30,000', '0,000'],
                ].map(([c, l, s, r], i) => (
                  <tr key={c} className="pa-row-in" style={at(620 + i * 80)}>
                    <td><b>{c}</b></td><td><span className="pa-link">{l}</span></td>
                    <td data-right="">{s}</td><td data-right="">{r}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PanelShell>
      }
      act2={
        <PanelDetailCards
          embedded
          baseDelay={2300}
          route="→ /geri-cagirma/RCL-2026-003"
          routeTone="red"
          rail="trace"
          eyebrow="Geri Çağırma · Kök lot: ET-2026-001"
          title="RCL-2026-003"
          badges={[{ label: 'Açık', tone: 'red', filled: true }]}
          secondaryBtn="CSV İndir"
          leftTitle="Bloke Edilen Lotlar (2)"
          leftItems={[
            ['ET-2026-001', 'Bloke (geri çağr.)', 'red'],
            ['SUC-2026-045', 'Bloke (geri çağr.)', 'red'],
            ['SUC-2026-046', 'Aktif (etkilenmedi)', 'green'],
          ]}
          rightTitle="Aranacak Müşteriler"
          rightItems={[
            ['Bekleyen', '3 müşteri', 'red'],
            ['Stokta kalan', '2,000 adet'],
            ['Kalan Risk', '83,000 adet', 'red'],
          ]}
          columns={[
            { label: 'Müşteri', width: '28%' },
            { label: 'Lot', width: '28%' },
            { label: 'Kalan Risk', right: true, width: '20%' },
            { label: 'Durum', width: '24%' },
          ]}
          rows={[
            { cells: [{ text: 'Market A' }, { text: 'SUC-2026-045', link: true }, { text: '30,0', right: true, tone: 'red' }, { text: 'Bekliyor', status: 'red' }], alert: true },
            { cells: [{ text: 'Market B' }, { text: 'SUC-2026-045', link: true }, { text: '23,0', right: true, tone: 'red' }, { text: 'Bekliyor', status: 'red' }], alert: true },
            { cells: [{ text: 'Market C' }, { text: 'SUC-2026-045', link: true }, { text: '30,0', right: true, tone: 'red' }, { text: 'Bekliyor', status: 'red' }], alert: true },
          ]}
          toast={{ text: '2 lot bloke edildi, takip açıldı', tone: 'red', atMs: 420 }}
        />
      }
    />
  )
}

// 9. Raporlar: sekme değişimi → Verim Karşılaştırması + CSV indir.
export function PanelReports() {
  return (
    <PanelSequence
      swapMs={1800}
      act1={
        <PanelShell embedded route="/raporlar" rail="home" eyebrow="Parçalama, dış üretim ve stok" title="Raporlar" secondaryBtn="Yazdır" primaryBtn="CSV indir">
          <div className="pa-tabs">
            <span className="pa-tab" data-active="">Parti Kârlılığı</span>
            <span className="pa-tab pa-press" style={at(950)}>Verim Karşılaştırması<Cursor ms={950} /></span>
            <span className="pa-tab">Üretim Maliyeti</span>
            <span className="pa-tab">Stok Değerleme</span>
          </div>
          <div className="pa-table-card">
            <table className="pa-table">
              <thead>
                <tr><th>Emir</th><th>Tedarikçi</th><th data-right="">Maliyet</th><th data-right="">Brüt Kâr</th></tr>
              </thead>
              <tbody>
                {[
                  ['CUT-2026-012', 'Yayla Hayvancılık', '287,50 €', '+42,10 €'],
                  ['CUT-2026-013', 'Palandöken Et', '275,00 €', '+28,50 €'],
                ].map(([o, s, c, p]) => (
                  <tr key={o}><td><span className="pa-link">{o}</span></td><td>{s}</td><td data-right="">{c}</td><td data-right="" className="pa-cell-green">{p}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </PanelShell>
      }
      act2={
        <PanelShell
          embedded
          route="Verim · CSV İndirildi"
          routeTone="green"
          rail="home"
          eyebrow="Parçalama, dış üretim ve stok"
          title="Raporlar"
          secondaryBtn="Yazdır"
          primaryBtn="CSV indir"
          primaryHit={2650}
        >
          <div className="pa-tabs">
            <span className="pa-tab">Parti Kârlılığı</span>
            <span className="pa-tab" data-active="">Verim Karşılaştırması</span>
            <span className="pa-tab">Üretim Maliyeti</span>
            <span className="pa-tab">Stok Değerleme</span>
          </div>
          <div className="pa-table-card">
            <table className="pa-table">
              <thead>
                <tr><th>Emir</th><th>Tür</th><th data-right="">Verim</th><th data-right="">Ort. Farkı</th></tr>
              </thead>
              <tbody>
                <tr className="pa-row-in pa-row-new" style={at(2020)}><td><span className="pa-link">CUT-2026-012</span></td><td>Kuzu</td><td data-right="">%88,0</td><td data-right="" className="pa-cell-green">+%2,1</td></tr>
                <tr className="pa-row-in" style={at(2120)}><td><span className="pa-link">CUT-2026-013</span></td><td>Kuzu</td><td data-right="">%84,5</td><td data-right="" className="pa-cell-gold">−%1,4</td></tr>
              </tbody>
            </table>
          </div>
          <div className="pa-toast" style={at(3250)}>
            <IconDownload size={12} stroke={2.2} />
            verim-karsilastirmasi.csv indirildi
          </div>
        </PanelShell>
      }
    />
  )
}

// 10. Ayarlar: Kaydet → onay şeridi + gizlenmiş API anahtarı + etkin varsayılanlar.
export function PanelSettings() {
  return (
    <PanelSequence
      swapMs={2150}
      act1={
        <PanelShell embedded route="/ayarlar" rail="home" eyebrow="Tüm kullanıcılar için geçerli varsayılanlar" title="Ayarlar" primaryBtn="Kaydet" primaryHit={1300}>
          <div className="pa-cards-2" style={{ flex: 1 }}>
            <div className="pa-card pa-in" style={at(120)}>
              <div className="pa-card-title">Parçalama Ayarları</div>
              <div>
                <span className="pa-field-label">Varsayılan maliyet dağıtımı</span>
                <div className="pa-input"><span className="pa-input-val pa-type" style={at(380)}>Satış değerine göre</span></div>
              </div>
              <div>
                <span className="pa-field-label">Ağırlık toleransı (kg)</span>
                <div className="pa-input"><span className="pa-input-val pa-type" style={at(620)}>0,050</span></div>
              </div>
            </div>
            <div className="pa-card pa-in" style={at(240)}>
              <div className="pa-card-title">Asistan & OCR Modeli</div>
              <div>
                <span className="pa-field-label">OpenRouter API anahtarı</span>
                <div className="pa-input"><span className="pa-input-val pa-type" style={at(840)}>sk-or-v1-a8f3...</span></div>
              </div>
              <div>
                <span className="pa-field-label">Seçili model</span>
                <div className="pa-input"><span className="pa-input-val pa-type" style={at(1040)}>google/gemini-2.5-flash</span></div>
              </div>
            </div>
          </div>
        </PanelShell>
      }
      act2={
        <PanelShell embedded route="Kaydedildi" routeTone="green" rail="home" eyebrow="Tüm kullanıcılar için geçerli varsayılanlar" title="Ayarlar" primaryBtn="Kaydet">
          <div className="pa-banner pa-in" style={at(2250)}>
            <IconCheck size={13} stroke={2.6} />
            Değişiklikler tüm kullanıcılar için kaydedildi ve etkinleştirildi.
          </div>
          <div className="pa-cards-2" style={{ flex: 1 }}>
            <div className="pa-card pa-in" style={at(2350)}>
              <div className="pa-card-title">Etkin Parçalama Ayarları</div>
              <div className="pa-kv"><span>Dağıtım</span><b className="pa-cell-green">Satış değerine göre</b></div>
              <div className="pa-kv"><span>Tolerans</span><b>0,050 kg</b></div>
            </div>
            <div className="pa-card pa-in" style={at(2460)}>
              <div className="pa-card-title">Etkin Model & Güvenlik</div>
              <div className="pa-kv"><span>API anahtarı</span><b className="pa-cell-green">Kayıtlı (gizlendi)</b></div>
              <div className="pa-kv"><span>Model</span><b>gemini-2.5-flash</b></div>
            </div>
          </div>
        </PanelShell>
      }
    />
  )
}

export { IconAlertTriangle }
