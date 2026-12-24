import { APP_SLUG } from '@/lib/app'
import { parseRef } from '@/lib/effects'
import { formatNumber, formatTrim, formatWithUnits } from '@/lib/format'
import type { ParamSpec } from '@/lib/params'
import { QUANTITIES } from '@/lib/quantities'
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

/** Page references stand in German in `effects.ts`, `formulas.ts` and `constants.ts` ("S. 115", "Zusatz MOS S. 73") */
export function formatRef(ref: string): string {
  const r = parseRef(ref)
  const loc = (s: string) =>
    s
      .replaceAll('S.', m.page)
      .replaceAll('Zusatz Bandlücke', m.supplementGap)
      .replaceAll('Zusatz MOS', m.supplementMos)
  if (r.kind === 'beyond') return m.beyond
  if (r.kind === 'derived') return `${m.derived} ${loc(r.text)}`
  return loc(r.text)
}

export function lensName(l: string): string {
  switch (l) {
    case 'bands':
      return m.lensBands
    case 'field':
      return m.lensField
    case 'densities':
      return m.lensDensities
    case 'currents':
      return m.lensCurrents
    case 'cross':
      return m.lensCross
    default:
      return m.lensAlong
  }
}

export function paramText(sp: ParamSpec, v: number, sign = 1): string {
  if (sp.kind === 'logOff' && v === 0) return m.none
  if (sp.key === 'light') return `${formatTrim(Math.round(v * 100))} %`
  if (sp.key === 'hnu') return `${formatNumber(v)} eV`
  if (sp.key === 'T') return `${formatTrim(Math.round(v))} K`
  return formatWithUnits(sign * v, QUANTITIES[sp.quantity].units)
}

/** A part of a whole: "12 %", a small one as "3 in 1000" */
export function formatShare(x: number): string {
  if (x <= 0) return '0'
  if (x >= 0.05) return `${Math.round(x * 100)} %`
  const denom = 10 ** Math.ceil(-Math.log10(x) + 1)
  const k = Math.round(x * denom)
  return m.nIn(String(k), formatNumber(denom))
}
