// Çok dilli arayüz (TR / DE / EN) altyapısı.
// Tüm metinler Türkçe kaynak anahtarıyla tutulur; DE ve EN sözlüklerinde karşılığı varsa çevrilir.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DE } from './locales/de'
import { EN } from './locales/en'

export type Lang = 'tr' | 'de' | 'en'

export interface LanguageOption {
  code: Lang
  short: string
  native: string
  locale: string
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'tr', short: 'TR', native: 'Türkçe', locale: 'tr-TR' },
  { code: 'de', short: 'DE', native: 'Deutsch', locale: 'de-DE' },
  { code: 'en', short: 'EN', native: 'English', locale: 'en-US' },
]

const STORAGE_KEY = 'avatar-lang'

const DICTS: Record<Lang, Record<string, string>> = {
  tr: {},
  de: DE,
  en: EN,
}

function isLang(v: unknown): v is Lang {
  return v === 'tr' || v === 'de' || v === 'en'
}

function readInitialLang(): Lang {
  if (typeof window === 'undefined') return 'tr'
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (isLang(stored)) return stored
  } catch {
    // localStorage erişilemezse varsayılan Türkçe kalır.
  }
  return 'tr'
}

let currentLang: Lang = readInitialLang()

export function getLang(): Lang {
  return currentLang
}

export function getLocale(): string {
  return LANGUAGES.find((l) => l.code === currentLang)?.locale ?? 'tr-TR'
}

function interpolate(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match)
}

/** Kaynak Türkçe metni etkin dile çevirir. Sözlükte yoksa kaynak metin aynen döner. */
export function t(text: string, vars?: Record<string, string | number>): string {
  if (!text) return text
  const dict = DICTS[currentLang]
  const raw = dict[text] ?? text
  return interpolate(raw, vars)
}

/** String olan React düğümlerini otomatik çevirir (ortak başlık, rozet, tablo başlığı bileşenleri için). */
export function tNode(node: ReactNode): ReactNode {
  if (typeof node === 'string') return t(node)
  return node
}

interface I18nContextValue {
  lang: Lang
  locale: string
  setLang: (next: Lang) => void
  t: (text: string, vars?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const initial = readInitialLang()
    currentLang = initial
    return initial
  })

  const setLang = useCallback((next: Lang) => {
    currentLang = next
    setLangState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }, [])

  useEffect(() => {
    currentLang = lang
    document.documentElement.lang = lang
    document.title = t('Lot İzlenebilirlik')
  }, [lang])

  const value = useMemo<I18nContextValue>(() => ({
    lang,
    locale: LANGUAGES.find((l) => l.code === lang)?.locale ?? 'tr-TR',
    setLang,
    t: (text, vars) => {
      if (!text) return text
      const raw = DICTS[lang][text] ?? text
      return interpolate(raw, vars)
    },
  }), [lang, setLang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (ctx) return ctx
  return {
    lang: currentLang,
    locale: getLocale(),
    setLang: () => {},
    t,
  }
}
