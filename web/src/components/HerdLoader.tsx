// Bekleme ekranı: ekranda yürüyen inek, koyun ve dana sürüsü, altında "Yükleniyor".
// HerdLoader sayfa içindeki beklemeler, RouteHerd sayfa geçişleri, BusyHerd uzun süren kayıt işlemleri içindir.
import { useIsFetching, useIsMutating } from '@tanstack/react-query'
import { useEffect, useState, type CSSProperties } from 'react'
import { useI18n } from '../lib/i18n'
import './herd.css'

// Sayfa geçişinde sürünün en az görüneceği süre. Yerelde sayfalar anında geldiği için olmasa hiç görünmez.
const ROUTE_MIN_MS = 800
// Kayıt işlemi bundan kısa sürerse sürü hiç açılmaz; ekran boşuna yanıp sönmesin.
const BUSY_DELAY_MS = 500

type Kind = 'cow' | 'sheep' | 'calf'

function Legs({ x, top, height, width, fill, phase }: {
  x: number[]; top: number; height: number; width: number; fill: string; phase: 'a' | 'b'
}) {
  return x.map((left, i) => (
    <rect key={left} className={`herd-leg herd-leg-${i % 2 ? (phase === 'a' ? 'b' : 'a') : phase}`}
      x={left} y={top} width={width} height={height} rx={width / 2} fill={fill} />
  ))
}

// İnek ve dana aynı gövdeyi paylaşır; dana boynuzsuz, memesiz ve kahverengidir.
function Cattle({ calf }: { calf?: boolean }) {
  const hide = calf ? '#c98a52' : '#fbfaf7'
  const patch = calf ? '#f6e7d4' : '#2b2723'
  return (
    <svg viewBox="0 0 104 72" className="herd-art">
      <Legs x={[24, 62]} top={44} height={24} width={7} fill={calf ? '#a86f3e' : '#d9d4ca'} phase="b" />
      <path d="M17 29 C7 31 9 44 8 51" fill="none" />
      <ellipse cx="8" cy="54" rx="3" ry="5" fill={patch} />
      <rect x="15" y="21" width="64" height="31" rx="15" fill={hide} />
      <g stroke="none" fill={patch}>
        <path d="M27 22 C38 21 46 25 42 32 C39 39 28 36 25 31 C22 27 22 23 27 22Z" />
        <path d="M55 35 C63 32 72 38 67 45 C62 51 50 49 50 43 C50 39 51 37 55 35Z" />
      </g>
      {!calf && <path d="M38 51 q7 11 15 0z" fill="#f2a9a0" />}
      <Legs x={[31, 69]} top={45} height={24} width={7} fill={hide} phase="a" />
      {!calf && <path d="M80 12 q-3 -8 3 -10 M90 12 q5 -6 1 -10" fill="none" />}
      <ellipse cx="74" cy="17" rx="7" ry="3.5" transform="rotate(-20 74 17)" fill={hide} />
      <path d="M75 17 C76 8 94 8 95 18 L98 30 C99 38 85 41 80 35Z" fill={hide} />
      <ellipse cx="91" cy="32" rx="9" ry="7" fill="#f2a9a0" />
      <g stroke="none" fill="#2b2723">
        <circle cx="86" cy="20" r="2.2" />
        <circle cx="89" cy="32" r="1.2" />
        <circle cx="95" cy="32" r="1.2" />
      </g>
    </svg>
  )
}

const WOOL: [number, number, number][] = [
  [24, 34, 11], [34, 25, 12], [48, 22, 13], [61, 27, 12], [66, 37, 11], [55, 44, 12], [40, 45, 12], [28, 43, 10], [45, 34, 17],
]

function Sheep() {
  const wool = WOOL.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)
  return (
    <svg viewBox="0 0 92 72" className="herd-art">
      <Legs x={[29, 53]} top={48} height={20} width={6} fill="#4a433c" phase="b" />
      {/* Önce kalın konturlu, sonra konturusuz çizilir: daireler tek bir post gibi görünür. */}
      <g fill="#f4efe4" strokeWidth={4}>{wool}</g>
      <g fill="#f4efe4" stroke="none">{wool}</g>
      <Legs x={[37, 60]} top={50} height={19} width={6} fill="#4a433c" phase="a" />
      <path d="M66 23 C73 16 86 24 85 36 C85 45 74 45 70 39Z" fill="#4a433c" />
      <ellipse cx="68" cy="26" rx="8" ry="4" transform="rotate(-25 68 26)" fill="#4a433c" />
      <circle cx="69" cy="18" r="6" fill="#f4efe4" />
      <circle cx="79" cy="29" r="2.4" fill="#fff" stroke="none" />
      <circle cx="79.6" cy="29" r="1.2" fill="#2b2723" stroke="none" />
    </svg>
  )
}

const ART: Record<Kind, () => JSX.Element> = { cow: () => <Cattle />, calf: () => <Cattle calf />, sheep: Sheep }

// at: yürüyüş turunun neresinden başladığı (0-1). Böylece sürü ilk anda ekrana yayılmış olur.
interface Walker { kind: Kind; at: number; back?: boolean }

const row = (kinds: Kind[], shift: number, back?: boolean): Walker[] =>
  kinds.map((kind, i) => ({ kind, back, at: (i + shift) / kinds.length }))

const HERD = [
  ...row(['sheep', 'calf', 'cow', 'sheep', 'calf'], 0.5, true),
  ...row(['cow', 'sheep', 'calf', 'cow', 'sheep'], 0),
]
const SMALL_HERD = row(['cow', 'sheep', 'calf'], 0)

export default function HerdLoader({ compact, label = 'Yükleniyor' }: { compact?: boolean; label?: string }) {
  const { t } = useI18n()
  return (
    <div className="herd" data-compact={compact || undefined} role="status">
      <div className="herd-stage" aria-hidden>
        {(compact ? SMALL_HERD : HERD).map(({ kind, at, back }, i) => {
          const Art = ART[kind]
          return (
            <span key={i} className="herd-walker" data-kind={kind} data-back={back || undefined} style={{ '--at': at } as CSSProperties}>
              <Art />
            </span>
          )
        })}
      </div>
      <p className="herd-label">
        {t(label)}
        <span className="herd-dots" aria-hidden><i>.</i><i>.</i><i>.</i></span>
      </p>
    </div>
  )
}

// Her sayfa geçişinde `key={pathname}` ile yeniden kurulur: en az ROUTE_MIN_MS görünür,
// sayfanın ilk verisi henüz gelmediyse o gelene kadar kalır. Menü ve üst çubuk açıkta kalır.
export function RouteHerd() {
  const loading = useIsFetching({ predicate: (q) => q.state.data === undefined }) > 0
  const [waited, setWaited] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), ROUTE_MIN_MS)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (waited && !loading) setDone(true) // sonraki arka plan sorguları sürüyü geri getirmesin
  }, [waited, loading])
  if (done) return null
  return <div className="herd-overlay no-print" data-kind="route"><HerdLoader /></div>
}

// Kaydetme, fatura okuma gibi uzun süren işlemler. `meta: { quiet: true }` olanlar (sohbet) sayılmaz.
export function BusyHerd() {
  const busy = useIsMutating({ predicate: (m) => !m.options.meta?.quiet }) > 0
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!busy) return setShown(false)
    const t = setTimeout(() => setShown(true), BUSY_DELAY_MS)
    return () => clearTimeout(t)
  }, [busy])
  if (!busy || !shown) return null
  return <div className="herd-overlay no-print" data-kind="busy"><HerdLoader label="İşleniyor" /></div>
}
