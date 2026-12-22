import { APP_SLUG } from '@/lib/app'
import { de, en, type Messages } from '@/messages'

/**
 * Deutsch und Englisch, nach der Sprache des Browsers. Die Tabs unter „Allgemein“ in den
 * Einstellungen überschreiben sie (gespeichert auf dem Gerät). Eine Seite behält die Sprache, mit
 * der sie startet: jeder Wechsel lädt neu, so muss nichts darauf hören.
 */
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
    /* Speicher nicht verfügbar */
  }
  // manche WebViews melden eine leere Liste: dann die eine Sprache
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

export function setLocale(next: Locale) {
  try {
    localStorage.setItem(KEY, next)
  } catch {
    return // ohne Speicher bliebe es nach dem Neuladen bei der alten Sprache
  }
  location.reload()
}

/**
 * Ein anderer Tab hat die Sprache gewechselt (oder den Speicher geleert): mitziehen. Eine Seite aus dem
 * Verlauf hat das womöglich verpasst (siehe `onOtherTab`).
 */
export function followLocaleOfOtherTabs() {
  const follow = () => {
    if (resolveLocale() !== locale) location.reload()
  }
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === KEY) follow()
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) follow()
  })
}

/**
 * Text eines Effekts, beim pnp, pFET und p-Halbleiter (`mirrored`, siehe `mirroredTexts`) mit Löchern
 * statt Elektronen und gespiegelten Spannungen, wo es darauf ankommt.
 */
export function effectText(sim: string, key: string, mirrored = false): { title: string; text: string } | undefined {
  const t = m.effects[`${sim}.${key}`]
  const mt = mirrored ? m.effectsMirrored[`${sim}.${key}`] : undefined
  return t && mt ? { ...t, text: mt } : t
}

export type Localized = { de: string; en: string }

export function localized(v: Localized): string {
  return v[locale]
}



