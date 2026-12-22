import { afterEach, describe, expect, it, vi } from 'vitest'

import { de, en } from '@/messages'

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
