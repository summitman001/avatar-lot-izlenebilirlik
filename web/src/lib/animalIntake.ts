// Hayvan girişi ve parçalama tahmini ortak etiketleri, tarih dönüşümü ve tam (BigInt) önizleme hesabı.
// Sözleşme: docs/hayvan-girisi-gorev-dosyasi.md, Bölüm 4.1 ve 4.3.

import type {
  AgeClass, AnimalIntakeMode, AnimalIntakeStatus, AnimalSex, AnimalSpecies,
  CarcassKind, CarcassState, CutType, FatClass, IntakePartKey, PriceBasis,
} from './api'
import { num } from './format'
import { t } from './i18n'

export const INTAKE_MODE_LABEL: Record<AnimalIntakeMode, string> = {
  carcass: 'Kesilmiş (karkas)',
  live: 'Canlı',
}

export const INTAKE_STATUS: Record<AnimalIntakeStatus, { label: string; color: string }> = {
  draft: { label: 'Taslak', color: 'gray' },
  received: { label: 'Teslim alındı', color: 'gold' },
  slaughtered: { label: 'Kesildi', color: 'brand' },
  cancelled: { label: 'İptal', color: 'gray' },
}

export const SPECIES_LABEL: Record<AnimalSpecies, string> = {
  lamb: 'Koyun',
  beef: 'Dana',
}

export const CARCASS_KIND_LABEL: Record<CarcassKind, string> = {
  bone_in: 'Kemikli',
  boneless: 'Kemiksiz',
}

/** "Dana · Kemikli" gibi; koyunda yalnız tür. */
export function speciesText(species: AnimalSpecies, kind: CarcassKind | null): string {
  return kind ? `${t(SPECIES_LABEL[species])} · ${t(CARCASS_KIND_LABEL[kind])}` : t(SPECIES_LABEL[species])
}

export const PRICE_BASIS_LABEL: Record<PriceBasis, string> = {
  per_kg: 'Kg başına',
  per_head: 'Baş başına',
}

export const CARCASS_STATE_LABEL: Record<CarcassState, string> = {
  hot: 'Sıcak',
  cold: 'Soğuk',
}

export const SEX_LABEL: Record<AnimalSex, string> = {
  male: 'Erkek',
  female: 'Dişi',
}

export const AGE_CLASS_LABEL: Record<AnimalSpecies, Record<AgeClass, string>> = {
  lamb: {
    young: 'Kuzu (12 aydan küçük)',
    yearling: 'Toklu (12–24 ay)',
    adult: 'Koyun (24 aydan büyük)',
  },
  beef: {
    young: 'Buzağı (12 aydan küçük)',
    yearling: 'Dana (12–24 ay)',
    adult: 'Tosun / Sığır (24 aydan büyük)',
  },
}

/** Sığırda yaş sınıfı adı seçilen cinsiyete göre değişir (Erkek: Dana/Tosun, Dişi: Düve/İnek). */
export function ageClassLabel(species: AnimalSpecies, ageClass: AgeClass, sex?: AnimalSex | '' | null): string {
  if (species !== 'beef') return t(AGE_CLASS_LABEL[species][ageClass])
  if (ageClass === 'young') return t(AGE_CLASS_LABEL.beef.young)
  if (ageClass === 'yearling') {
    return t(sex === 'female' ? 'Düve (12–24 ay)' : sex === 'male' ? 'Dana (12–24 ay)' : 'Dana / Düve (12–24 ay)')
  }
  return t(sex === 'female' ? 'İnek (24 aydan büyük)' : sex === 'male' ? 'Tosun (24 aydan büyük)' : 'Tosun / İnek (24 aydan büyük)')
}

export const FAT_CLASS_LABEL: Record<FatClass, string> = {
  lean: 'Az yağlı',
  medium: 'Orta',
  fat: 'Yağlı',
}

export const CUT_TYPE_LABEL: Record<CutType, string> = {
  but: 'But',
  kol: 'Kol',
  sirt: 'Sırt (pirzola)',
  kaburga: 'Kaburga',
  gerdan: 'Gerdan',
  kiyma: 'Kıyma',
  fire: 'Fire',
  sucuk: 'Sucuk',
  other: 'Diğer',
  dana_bonfile: 'Dana bonfile',
  dana_antrikot: 'Dana antrikot',
  dana_roastbeef: 'Dana roastbeef',
  dana_but: 'Dana but',
  dana_dos: 'Dana döş',
  dana_kaburga: 'Dana kaburga',
  dana_onkol: 'Dana ön kol',
  dana_boyun: 'Dana boyun',
  dana_kiymalik: 'Dana kıymalık',
  dana_kemik_fire: 'Dana kemik / fire',
}

export const CUT_TYPE_OPTIONS: { value: CutType; label: string }[] = (
  Object.keys(CUT_TYPE_LABEL) as CutType[]
).map((value) => ({ value, label: CUT_TYPE_LABEL[value] }))

export const PART_LABEL: Record<IntakePartKey, string> = {
  but: 'But',
  kol: 'Kol',
  sirt: 'Sırt',
  kaburga: 'Kaburga',
  gerdan: 'Gerdan',
  kiyma: 'Kıyma',
  fire: 'Fire',
  bonfile: 'Bonfile',
  antrikot: 'Antrikot',
  roastbeef: 'Roastbeef',
  dos: 'Döş',
  onkol: 'Ön Kol',
  boyun: 'Boyun',
  kiymalik: 'Kıymalık',
  kemik_fire: 'Kemik / Fire',
}

/** Şemada bölgesi olmayan, altta ayrıca gösterilen parçalar. */
export const OFF_DIAGRAM_PARTS: Record<AnimalSpecies, IntakePartKey[]> = {
  lamb: ['kiyma', 'fire'],
  beef: ['kiymalik', 'kemik_fire'],
}

export const isWastePart = (part: IntakePartKey) => part === 'fire' || part === 'kemik_fire'

export interface OffalForecastItem {
  key: string
  label: string
  kgLow: string
  kgMid: string
  kgHigh: string
  salePrice: string
}

interface OffalSpec {
  key: string
  label: string
  low: number
  mid: number
  high: number
  salePrice: string
}

// Karkas dışı sakatat tahminleri: oranlar karkas ağırlığına göredir, şemada ve karkas toplamında yer almaz.
const OFFAL_SPECS: Record<AnimalSpecies, OffalSpec[]> = {
  lamb: [
    { key: 'karaciger', label: 'Karaciğer', low: 0.028, mid: 0.032, high: 0.036, salePrice: '14.5000' },
    { key: 'yurek', label: 'Yürek', low: 0.008, mid: 0.009, high: 0.010, salePrice: '9.5000' },
    { key: 'bobrek', label: 'Böbrek', low: 0.005, mid: 0.006, high: 0.007, salePrice: '11.0000' },
    { key: 'iskembe', label: 'İşkembe', low: 0.040, mid: 0.045, high: 0.050, salePrice: '7.5000' },
    { key: 'kelle', label: 'Kelle', low: 0.058, mid: 0.065, high: 0.072, salePrice: '6.5000' },
    { key: 'paca', label: 'Paça', low: 0.025, mid: 0.028, high: 0.031, salePrice: '6.0000' },
    { key: 'bagirsak', label: 'Bağırsak', low: 0.026, mid: 0.030, high: 0.034, salePrice: '12.0000' },
  ],
  beef: [
    { key: 'karaciger', label: 'Karaciğer', low: 0.019, mid: 0.022, high: 0.025, salePrice: '11.5000' },
    { key: 'yurek', label: 'Yürek', low: 0.007, mid: 0.008, high: 0.009, salePrice: '8.5000' },
    { key: 'bobrek', label: 'Böbrek', low: 0.0045, mid: 0.005, high: 0.0055, salePrice: '7.5000' },
    { key: 'iskembe', label: 'İşkembe', low: 0.032, mid: 0.036, high: 0.040, salePrice: '7.0000' },
    { key: 'dil', label: 'Dana Dili', low: 0.006, mid: 0.007, high: 0.008, salePrice: '15.5000' },
    { key: 'kelle', label: 'Kelle', low: 0.038, mid: 0.042, high: 0.046, salePrice: '5.5000' },
    { key: 'paca', label: 'Paça', low: 0.018, mid: 0.020, high: 0.022, salePrice: '5.0000' },
  ],
}

export function estimateOffalParts(
  species: AnimalSpecies,
  carcass: { low: string; mid: string; high: string },
): OffalForecastItem[] {
  const cLow = Math.max(0, Number(carcass.low) || 0)
  const cMid = Math.max(0, Number(carcass.mid) || 0)
  const cHigh = Math.max(0, Number(carcass.high) || 0)
  return OFFAL_SPECS[species].map((s) => ({
    key: s.key,
    label: s.label,
    kgLow: (cLow * s.low).toFixed(3),
    kgMid: (cMid * s.mid).toFixed(3),
    kgHigh: (cHigh * s.high).toFixed(3),
    salePrice: s.salePrice,
  }))
}

const UNKNOWN_FIELD_LABEL: Record<string, string> = {
  sex: 'cinsiyet',
  age_class: 'yaş sınıfı',
  fat_class: 'yağlılık',
}

export function formatUnknownFieldsHint(unknownFields: string[]): string {
  const names = unknownFields.map((f) => UNKNOWN_FIELD_LABEL[f] ?? f)
  if (names.length === 0) return ''
  const joined = names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}`
  return `${joined.charAt(0).toLocaleUpperCase('tr') + joined.slice(1)} girilirse aralık daralabilir`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

// Tarayıcının yerel saatinde <input type="datetime-local"> için "YYYY-MM-DDTHH:mm" üretir.
export function toLocalDateTimeInput(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date()
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function localDateTimeToUtcIso(localVal: string): string {
  if (!localVal) return ''
  const d = new Date(localVal)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

// ---------------------------------------------------------------------------
// Tam ondalık (BigInt) önizleme hesapları — JS float kayması olmadan
// ---------------------------------------------------------------------------

interface ScaledDec {
  value: bigint
  scale: number
}

function parseDec(raw: string | number | null | undefined): ScaledDec | null {
  if (raw == null || raw === '') return null
  const s = String(raw).trim().replace(',', '.')
  const m = /^([+-]?)(\d+)(?:\.(\d*))?$/.exec(s)
  if (!m) return null
  const neg = m[1] === '-'
  const frac = m[3] ?? ''
  const digits = (m[2] + frac).replace(/^0+(?=\d)/, '') || '0'
  const val = BigInt(digits)
  return { value: neg ? -val : val, scale: frac.length }
}

function pow10(n: number): bigint {
  return 10n ** BigInt(n)
}

function roundHalfUp(d: ScaledDec, targetScale: number): bigint {
  if (d.scale <= targetScale) {
    return d.value * pow10(targetScale - d.scale)
  }
  const diff = d.scale - targetScale
  const div = pow10(diff)
  const neg = d.value < 0n
  const abs = neg ? -d.value : d.value
  let q = abs / div
  const rem = abs % div
  if (rem * 2n >= div) q += 1n
  return neg ? -q : q
}

function formatScaled(val: bigint, scale: number): string {
  const neg = val < 0n
  const abs = neg ? -val : val
  const s = abs.toString().padStart(scale + 1, '0')
  const intPart = s.slice(0, s.length - scale)
  const fracPart = scale > 0 ? s.slice(s.length - scale) : ''
  return (neg ? '-' : '') + intPart + (scale > 0 ? '.' + fracPart : '')
}

export function computeIntakePreview(params: {
  mode: AnimalIntakeMode
  priceBasis: PriceBasis
  liveWeightKg: string
  carcassWeightKg: string
  unitPrice: string
  transportCost: string
  slaughterCost: string
}): { totalPrice: string | null; totalCost: string | null } {
  const unit = parseDec(params.unitPrice)
  if (!unit || unit.value < 0n) return { totalPrice: null, totalCost: null }

  let totalPriceCents: bigint
  if (params.priceBasis === 'per_head') {
    totalPriceCents = roundHalfUp(unit, 2)
  } else {
    const w = parseDec(params.mode === 'live' ? params.liveWeightKg : params.carcassWeightKg)
    if (!w || w.value <= 0n) return { totalPrice: null, totalCost: null }
    totalPriceCents = roundHalfUp({ value: w.value * unit.value, scale: w.scale + unit.scale }, 2)
  }

  const transport = parseDec(params.transportCost)
  const slaughter = params.mode === 'live' ? parseDec(params.slaughterCost) : null
  let totalCostCents = totalPriceCents
  if (transport && transport.value >= 0n) totalCostCents += roundHalfUp(transport, 2)
  if (slaughter && slaughter.value >= 0n) totalCostCents += roundHalfUp(slaughter, 2)

  return {
    totalPrice: formatScaled(totalPriceCents, 2),
    totalCost: formatScaled(totalCostCents, 2),
  }
}

// Alış ve satış penceresindeki toplam: satırlar sunucudaki gibi (domain/rounding.go) tek tek kuruşa yuvarlanıp
// toplanır; miktarı veya fiyatı eksik satır sayılmaz.
export function sumLineTotals(lines: { qty: number | ''; unitPrice: number | '' }[]): string {
  let cents = 0n
  for (const l of lines) {
    const q = parseDec(l.qty)
    const p = parseDec(l.unitPrice)
    if (q && p) cents += roundHalfUp({ value: q.value * p.value, scale: q.scale + p.scale }, 2)
  }
  return formatScaled(cents, 2)
}

// Oran string'ini ("0.4600" / "0.4650") tam yüzdeye ("46" / "47") çevirir.
export function scalePct(ratioStr: string): string {
  const d = parseDec(ratioStr)
  if (!d) return num(ratioStr)
  if (d.scale <= 2) {
    const scaled = d.value * pow10(2 - d.scale)
    return num(scaled.toString(), 0, 0)
  }
  return num(formatScaled(d.value, d.scale - 2), 0, 0)
}
