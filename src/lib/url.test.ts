import { afterEach, describe, expect, it, vi } from 'vitest'

import { writeAddress } from '@/lib/url'

afterEach(() => vi.unstubAllGlobals())

function browser(hash: string, replace = (location: { hash: string }, to: string) => void (location.hash = to)) {
  const location = { hash }
  const replaceState = vi.fn((_state: unknown, _title: string, to: string) => replace(location, to))
  vi.stubGlobal('window', { location, history: { replaceState } })
  return { location, replaceState }
}

describe('the state in the address', () => {
  it('replaces the one the app wrote last', () => {
    const { location } = browser('#a')
    expect(writeAddress('#b', '#a')).toBe('#b')
    expect(location.hash).toBe('#b')
  })

  it('is as the browser writes it, or the next change would take it for the link of somebody else', () => {
    browser('#a', (location, to) => void (location.hash = encodeURI(to)))
    expect(writeAddress('#b c', '#a')).toBe('#b%20c')
  })

  it('leaves a link alone that was just pasted, and an address that is already right', () => {
    const { replaceState } = browser('#pasted')
    expect(writeAddress('#b', '#a')).toBe('#a')
    expect(writeAddress('#pasted', '#pasted')).toBe('#pasted')
    expect(replaceState).not.toHaveBeenCalled()
  })

  it('waits for the next change when the browser refuses, as Safari does after 100 calls', () => {
    browser('#a', () => {
      throw new DOMException('too many', 'SecurityError')
    })
    expect(writeAddress('#b', '#a')).toBe('#a')
  })
})
