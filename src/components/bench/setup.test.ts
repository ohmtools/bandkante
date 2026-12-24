import { describe, expect, it } from 'vitest'

import { opened, popupOpened, turned, type Setup } from '@/components/bench/setup'

const ON_BENCH: Setup = { behind: false, open: false, popup: null }

describe('Setup of the device over a turn', () => {
  it('opens with the popup that was open on the bench, or nobody would find it again', () => {
    const lifetime = popupOpened(ON_BENCH, 'lifetime', true)
    expect(turned(lifetime, true)).toEqual({ behind: true, open: true, popup: 'lifetime' })
  })

  it('stays closed when nothing was open', () => {
    expect(turned(ON_BENCH, true)).toEqual({ behind: true, open: false, popup: null })
  })

  it('is gone on the bench, where a popup opened in it stays open', () => {
    const inSetup = popupOpened(opened({ ...ON_BENCH, behind: true }, true), 'material', true)
    expect(turned(inSetup, false)).toEqual({ behind: false, open: false, popup: 'material' })
  })

  it('takes the popup opened in it along when it closes', () => {
    const inSetup: Setup = { behind: true, open: true, popup: 'material' }
    expect(opened(inSetup, false)).toEqual({ behind: true, open: false, popup: null })
  })

  it('a popup that closes late leaves the next one open', () => {
    const next = popupOpened(popupOpened(ON_BENCH, 'material', true), 'lifetime', true)
    expect(popupOpened(next, 'material', false).popup).toBe('lifetime')
  })
})
