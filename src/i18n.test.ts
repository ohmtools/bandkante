import { afterEach, describe, expect, it, vi } from 'vitest'

import { formatRef, formatShare, lensName, m, paramText } from '@/i18n'
import { spec } from '@/lib/params'
import { SIMS } from '@/lib/sims'
import { de, en } from '@/messages'
import { UIS } from '@/sims'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function changeLanguage(setItem: () => void) {
  vi.resetModules()
  const reload = vi.fn()
  vi.stubGlobal('navigator', { languages: ['de'], platform: '', userAgent: '' })
  vi.stubGlobal('location', { reload })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem })
  const toast = vi.fn()
  vi.doMock('@/lib/ohmtools/toast', () => ({ toast }))
  const { GeneralSettings } = await import('@/components/settings')
  const { LanguageTabs } = await import('@/components/ohmtools/settings')
  type Element = { type?: unknown; props?: { children?: unknown; onChange?: (l: string) => void } }
  const find = (e: unknown): Element | undefined => {
    if (Array.isArray(e)) return e.map(find).find(Boolean)
    const el = e as Element | null
    return el?.type === LanguageTabs ? el : el?.props ? find(el.props.children) : undefined
  }
  const prompt = { canInstall: false, iosHint: false } as Parameters<typeof GeneralSettings>[0]['prompt']
  find(GeneralSettings({ prompt }))!.props!.onChange!('en')
  return { reload, toast }
}

// Node counts as an English browser.
describe('texts put together', () => {
  it('a page reference is translated, with where it comes from', () => {
    expect(m).toBe(en)
    expect(formatRef('S. 115')).toBe('p. 115')
    expect(formatRef('Zusatz MOS S. 73')).toBe(`${en.supplementMos} p. 73`)
    expect(formatRef('derived: S. 127, 140')).toBe(`${en.derived} p. 127, 140`)
    expect(formatRef('beyond')).toBe(en.beyond)
  })

  it('a parameter has its unit; none, percent, energy and temperature are written their own way', () => {
    expect(paramText(spec('junction', 'ND'), 4.5e14)).toBe('4,5·10¹⁴ cm⁻³')
    expect(paramText(spec('crystal', 'NA'), 0)).toBe(en.none)
    expect(paramText(spec('junction', 'light'), 0.304)).toBe('30 %')
    expect(paramText(spec('junction', 'hnu'), 1.5)).toBe('1,50 eV')
    expect(paramText(spec('junction', 'T'), 300.4)).toBe('300 K')
  })

  it('a voltage of the mirrored device shows its own sign', () => {
    expect(paramText(spec('bipolar', 'UCE'), 5, -1)).toBe('−5,00 V')
  })

  it('a small share counts out of a power of ten, a larger one in percent', () => {
    expect(formatShare(0)).toBe('0')
    expect(formatShare(0.05)).toBe('5 %')
    expect(formatShare(0.0042)).toBe('42 in 10\u202f000')
  })

  it('every lens has a name of its own', () => {
    for (const sim of SIMS) expect(new Set(UIS[sim].lenses.map(lensName)).size).toBe(UIS[sim].lenses.length)
  })
})

describe('changing the language', () => {
  it('says in the current language that it stays when the storage is blocked or full, instead of doing nothing', async () => {
    const { reload, toast } = await changeLanguage(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(reload).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast.mock.calls[0]).toMatchObject([de.languageKept, { description: de.languageKeptText }])
    expect(en.languageKept).not.toBe(de.languageKept)
  })

  it('reloads without a message when the choice is stored', async () => {
    const { reload, toast } = await changeLanguage(() => {})
    expect(reload).toHaveBeenCalledTimes(1)
    expect(toast).not.toHaveBeenCalled()
  })
})
