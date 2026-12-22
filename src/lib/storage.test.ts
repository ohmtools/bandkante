import { afterEach, describe, expect, it, vi } from 'vitest'

import { onOtherTab } from '@/lib/storage'

describe('Werte, die ein anderer Tab ändert', () => {
  afterEach(() => vi.unstubAllGlobals())
  const fire = (target: EventTarget, type: string, props: object) => target.dispatchEvent(Object.assign(new Event(type), props))

  it('gelten nach einer Meldung und nach der Rückkehr aus dem Verlauf, sonst nicht', () => {
    const target = new EventTarget()
    vi.stubGlobal('window', target)
    const changed = vi.fn()
    const stop = onOtherTab(['shadows'], changed)
    fire(target, 'storage', { key: 'bandkante:lens' })
    // das erste Laden ist keine Rückkehr
    fire(target, 'pageshow', { persisted: false })
    expect(changed).toHaveBeenCalledTimes(0)
    fire(target, 'storage', { key: 'bandkante:shadows' })
    expect(changed).toHaveBeenCalledTimes(1)
    fire(target, 'pageshow', { persisted: true })
    expect(changed).toHaveBeenCalledTimes(2)
    stop()
    fire(target, 'pageshow', { persisted: true })
    fire(target, 'storage', { key: 'bandkante:shadows' })
    expect(changed).toHaveBeenCalledTimes(2)
  })
})
