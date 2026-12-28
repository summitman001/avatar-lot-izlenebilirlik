import {
  ActionIcon, Badge, Button, Card, Checkbox, createTheme, defaultVariantColorsResolver, Modal, NumberInput, Radio, Stepper, Table, ThemeIcon, Tooltip,
  type CSSVariablesResolver, type MantineColorsTuple, type VariantColorsResolver,
} from '@mantine/core'
import type { ClipboardEvent } from 'react'

// Palet: ana renkler siyah ve kemik beyazı; yan renkler kan kırmızısı ve koyu altın.
// Renk anlamları: brand (siyah) = ana eylem ve "tamam/kapandı", gold = uyarı ve süren iş,
// red = tehlike/ihlal, gray = nötr/bilgi, green = yalnızca "Aktif" durum yazısı. Mavi, turuncu gibi başka renk kullanılmaz.
// Açık temada her rengin 7. tonu, koyu temada 5. tonu dolgu rengidir (primaryShade).
// Kontrast (WCAG): yazı en az 4.5:1, giriş kutusu kenarı en az 3:1; tonlar buna göre seçildi.
const CARD = '#fffdf9' // kartlar ve giriş kutuları: neredeyse beyaz; sayfa zemini kemik beyazı (app.css --app-bg)
const INK = '#141210'

// Siyah (ana renk). Koyu temada dolgu kemik beyazına döner (cssVariablesResolver).
const brand: MantineColorsTuple = [
  '#f4f1eb', '#e4dfd5', '#c9c2b5', '#a9a194', '#898174',
  '#6a6357', '#4a453d', INK, '#0e0d0b', '#080706',
]

// Kan kırmızısı; 7. ton #841714.
const red: MantineColorsTuple = [
  '#fbedeb', '#f4d4d0', '#e7a9a2', '#d77b73', '#c65249',
  '#b3342c', '#9c231d', '#841714', '#6a110f', '#520c0a',
]

// Koyu altın sarısı; 7. ton #7f5f0c (yazı/dolgu), 6. ton #ae8413 (grafik çizgisi).
const gold: MantineColorsTuple = [
  '#fbf6e5', '#f4e7c1', '#e9d28e', '#debc5c', '#d3a836',
  '#c6981e', '#ae8413', '#7f5f0c', '#664c0a', '#4e3a07',
]

// Canlı yeşil, yalnızca "Aktif" yazısı için: açık temada 7. ton #15803d (kartta 4.9:1), koyu temada 4. ton #4ade80.
const green: MantineColorsTuple = [
  '#f0fdf4', '#dcfce7', '#bbf7d0', '#86efac', '#4ade80',
  '#22c55e', '#16a34a', '#15803d', '#166534', '#14532d',
]

// Kemik beyazıyla uyumlu sıcak gri. 2: kart kenarı, 4: giriş kutusu kenarı (3:1), 6: soluk yazı (5.7:1).
const gray: MantineColorsTuple = [
  '#f7f5f0', '#efebe3', '#e4dfd4', '#cfc8bb', '#958e81',
  '#7e776b', '#6b6458', '#544e45', '#3d3832', '#27241f',
]

// Koyu tema: 9 kenar çubuğu, 8 sayfa zemini, 7 kart, 6 giriş kutusu, 4 giriş kenarı (3:1), 2 soluk yazı, 0 yazı.
const dark: MantineColorsTuple = [
  '#ede8de', '#c9c3b7', '#a19a8e', '#79736a', '#736c62',
  '#36322e', '#262321', '#1b1917', '#131210', '#0b0a09',
]

// Dolgulu ana renk (siyah / koyu temada kemik beyazı) üstündeki yazı her zaman karşıt renk olsun.
const variantColorResolver: VariantColorsResolver = (input) => {
  const r = defaultVariantColorsResolver(input)
  return input.variant === 'filled' && input.color === 'brand' ? { ...r, color: 'var(--mantine-primary-color-contrast)' } : r
}

// Koyu temada ana dolgu kemik beyazı, üstündeki yazı siyah; bağlantılar iki temada da yazı rengindedir.
// Koyu temada okunurluk: altın dolgu bir ton koyu (üstünde kemik beyazı yazı), kırmızı/altın yazı açık ton.
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    '--mantine-primary-color-contrast': CARD,
  },
  dark: {
    '--mantine-color-brand-filled': 'var(--mantine-color-dark-0)',
    '--mantine-color-brand-filled-hover': 'var(--mantine-color-dark-1)',
    '--mantine-primary-color-contrast': INK,
    '--mantine-color-anchor': 'var(--mantine-color-dark-0)',
    '--mantine-color-gold-filled': 'var(--mantine-color-gold-7)',
    '--mantine-color-gold-filled-hover': 'var(--mantine-color-gold-8)',
    '--mantine-color-gold-text': 'var(--mantine-color-gold-4)',
    '--mantine-color-red-text': 'var(--mantine-color-red-3)',
    // Zeminsiz düğme ve açık rozet yazısı varsayılanda rengin 0. tonu (neredeyse beyaz); rengi belli olsun.
    '--mantine-color-red-light-color': 'var(--mantine-color-red-3)',
    '--mantine-color-gold-light-color': 'var(--mantine-color-gold-4)',
    '--mantine-color-green-light-color': 'var(--mantine-color-green-4)',
  },
})

const font = "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"

export const theme = createTheme({
  colors: { brand, red, gold, green, gray, dark },
  white: CARD,
  black: INK,
  primaryColor: 'brand',
  variantColorResolver,
  primaryShade: { light: 7, dark: 5 },
  defaultRadius: 'md',
  radius: { lg: '0.75rem' }, // kart ve tablo köşesi 12px
  fontFamily: font,
  headings: { fontFamily: font, fontWeight: '700' },
  components: {
    Card: Card.extend({ defaultProps: { radius: 'lg', padding: 'lg' } }),
    Checkbox: Checkbox.extend({ defaultProps: { iconColor: 'var(--mantine-primary-color-contrast)' } }),
    Radio: Radio.extend({ defaultProps: { iconColor: 'var(--mantine-primary-color-contrast)' } }),
    Stepper: Stepper.extend({ vars: () => ({ root: { '--stepper-icon-color': 'var(--mantine-primary-color-contrast)' } }) }),
    // miw: tablo hücresinde rozet en dar sütun olarak "Krit…" diye kırpılmasın, yazısı kadar yer kaplasın.
    Badge: Badge.extend({ defaultProps: { tt: 'none', fw: 600, radius: 'sm', miw: 'max-content' } }),
    // Lotlar ekranı dili: düğmeler varsayılanda zeminsiz; zemin yalnızca üzerine gelince yuvarlak çıkar.
    // Dolgulu (variant="filled") yalnızca form/pencerenin asıl kaydet-oluştur-onayla düğmesidir.
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle', radius: 'xl' } }),
    Button: Button.extend({ defaultProps: { variant: 'subtle', radius: 'xl' } }),
    // Sayı girişi Türkçe: "11,5" de "11.5" de yazılabilir, ekranda virgül görünür. Bileşenin verdiği değer
    // (number veya "11." gibi ara metin) nokta ondalıklıdır; API'ye giden format değişmez. valueIsNumericString:
    // metin değerler (ör. OCR'dan gelen "11.5") virgüllü değil nokta ondalıklı sayı olarak okunur.
    // Tek tek yazılan "." kütüphanece virgüle çevrilir; yapıştırılan "2.25" ise toplu eklendiği için nokta
    // atılırdı (225), bu yüzden onPaste'te virgüllü haline çevrilip eklenir.
    NumberInput: NumberInput.extend({
      defaultProps: {
        decimalSeparator: ',',
        allowedDecimalSeparators: ['.', ','],
        onPaste: (e: ClipboardEvent<HTMLInputElement>) => {
          const text = e.clipboardData.getData('text').trim()
          if (/^-?\d+\.\d+$/.test(text)) {
            e.preventDefault()
            document.execCommand('insertText', false, text.replace('.', ','))
          }
        },
        ...{ valueIsNumericString: true },
      },
    }),
    Modal: Modal.extend({ defaultProps: { radius: 'lg', centered: true, transitionProps: { transition: 'pop', duration: 200 } } }),
    Table: Table.extend({ defaultProps: { verticalSpacing: 'sm' } }),
    // variant verilmezse Mantine renk çözümleyiciyi atlar ve ikon beyaz kalır (koyu temada kemik beyazı zeminde görünmez).
    ThemeIcon: ThemeIcon.extend({ defaultProps: { variant: 'filled' } }),
    Tooltip: Tooltip.extend({ defaultProps: { radius: 'md', openDelay: 150 } }),
  },
})
