import { APP_SLUG } from '@/lib/app'
import { de, en, type Messages } from '@/messages'

export const locales = ['en', 'de'] as const
export type Locale = (typeof locales)[number]

const KEY = `${APP_SLUG}-locale`

function isLocale(v: unknown): v is Locale {
  return locales.some((l) => l === v)
}

function resolveLocale(): Locale {
  try {
    const stored = localStorage.getItem(KEY)
    if (isLocale(stored)) return stored
  } catch {
    // Storage blocked: follow the browser.
  }
  // Some web views report an empty list.
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLocale(base)) return base
  }
  return 'en'
}

const locale = resolveLocale()

export const m: Messages = locale === 'de' ? de : en

export function getLocale(): Locale {
  return locale
}

/** false: the language stays, because without storage the reload would bring back the old one */
export function setLocale(next: Locale): boolean {
  try {
    localStorage.setItem(KEY, next)
  } catch {
    return false
  }
  location.reload()
  return true
}

export function followLocaleOfOtherTabs() {
  const follow = () => {
    if (resolveLocale() !== locale) location.reload()
  }
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === KEY) follow()
  })
  // A page from the back/forward cache may have missed the storage event.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) follow()
  })
}

export function effectText(sim: string, key: string, mirrored = false): { title: string; text: string } | undefined {
  const t = m.effects[`${sim}.${key}`]
  const mt = mirrored ? m.effectsMirrored[`${sim}.${key}`] : undefined
  return t && mt ? { ...t, text: mt } : t
}

export type Localized = { de: string; en: string }

export function localized(v: Localized): string {
  return v[locale]
}
