// Sayfa rehberlerinin canlandırmaları. Her biri bir kez oynar, 5 saniyeyi geçmez ve son halinde durur (app.css "art-").
import { IconCheck, IconPointerFilled, type TablerIcon } from '@tabler/icons-react'
import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { StatusText } from './StatusText'

type Tone = 'green' | 'gold' | 'red' | 'gray'
const at = (ms: number) => ({ '--at': `${ms}ms` }) as CSSProperties // parçanın ortaya çıkma anı

const Frame = ({ kind, children }: { kind: string; children: ReactNode }) => (
  <div className={`intro-art art-${kind}`} aria-hidden>{children}</div>
)

// hit verilirse imleç gelip düğmeye basar.
const ArtButton = ({ label, hit, tone }: { label: string; hit?: number; tone?: 'red' }) => (
  <span className="art-btn" data-hit={hit != null || undefined} data-tone={tone} style={at(hit ?? 0)}>
    {label}{hit != null && <IconPointerFilled className="art-pointer" size={22} />}
  </span>
)

// Malın veya kaydın yolu: soldan sağa bağlanan simgeler.
export const Flow = ({ items }: { items: [TablerIcon, string][] }) => (
  <Frame kind="flow">
    {items.map(([Icon, label], i) => (
      <Fragment key={label}>
        {i > 0 && <span className="intro-flow" style={at(i * 700)}>{Array.from({ length: 8 }, (_, d) => <i key={d} />)}</span>}
        <span className="art-node art-in" style={at(100 + i * 700)}><b><Icon size={24} stroke={1.7} /></b>{label}</span>
      </Fragment>
    ))}
  </Frame>
)

// Küçük liste; hit satırına imleç basar.
export const Rows = ({ rows, hit }: { rows: [string, string, Tone?][]; hit?: number }) => (
  <Frame kind="rows">
    {rows.map(([label, value, tone], i) => (
      <span key={label} className="art-row art-in" style={at(150 + i * 350)}>
        {label}
        {tone ? <StatusText color={tone}>{value}</StatusText> : <b>{value}</b>}
        {i === hit && <span className="art-row-hit" style={at(1500)}><IconPointerFilled className="art-pointer" size={22} /></span>}
      </span>
    ))}
  </Frame>
)

// Kutular sırayla dolar, sonra düğmeye basılır.
export const Form = ({ fields, button }: { fields: [string, string][]; button?: string }) => (
  <Frame kind="form">
    <div className="art-fields" data-single={fields.length === 1 || undefined}>
      {fields.map(([label, value], i) => (
        <span key={label} className="art-field"><small>{label}</small><span><b style={at(300 + i * 500)}>{value}</b></span></span>
      ))}
    </div>
    {button && <ArtButton label={button} hit={400 + fields.length * 500} />}
  </Frame>
)

// Bir kayıt ve düğmeleri; hit düğmesine basılır.
export const Press = ({ text, sub, buttons, hit = 0, tone }: { text: string; sub?: string; buttons: string[]; hit?: number; tone?: 'red' }) => (
  <Frame kind="press">
    <div className="art-card art-in" style={at(100)}>
      <b>{text}</b>
      {sub && <small>{sub}</small>}
      <div className="art-btns">
        {buttons.map((b, i) => <ArtButton key={b} label={b} hit={i === hit ? 900 : undefined} tone={i === hit ? tone : undefined} />)}
      </div>
    </div>
  </Frame>
)

// size: çubuğun yüzde uzunluğu.
export const Bars = ({ bars }: { bars: [label: string, size: number, value: string, tone?: Tone][] }) => (
  <Frame kind="bars">
    {bars.map(([label, size, value, tone], i) => (
      <Fragment key={label}>
        <span>{label}</span>
        <span className="art-track"><i data-tone={tone} style={{ ...at(200 + i * 350), width: `${size}%` }} /></span>
        <b className="art-in" style={at(600 + i * 350)}>{value}</b>
      </Fragment>
    ))}
  </Frame>
)

// Sırayla tamamlanan aşamalar.
export const Stages = ({ items }: { items: string[] }) => (
  <Frame kind="stages">
    {items.map((label, i) => <span key={label} style={at(200 + i * 700)}><b><IconCheck size={18} stroke={2.4} /></b>{label}</span>)}
  </Frame>
)

// Taranan belge ve okunan alanlar.
export const Scan = ({ rows }: { rows: [string, string][] }) => (
  <Frame kind="scan">
    <span className="art-doc"><i /><i /><i /><i /><i /><i /></span>
    <div>
      {rows.map(([label, value], i) => (
        <span key={label} className="art-row art-in" style={at(800 + i * 500)}>{label}<b>{value}</b></span>
      ))}
    </div>
  </Frame>
)
