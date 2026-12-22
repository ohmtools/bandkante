import { afterEach, describe, expect, it, vi } from 'vitest'

import { onOtherTab } from '@/lib/storage'

describe('values changed by another tab', () => {
  afterEach(() => vi.unstubAllGlobals())
  const fire = (target: EventTarget, type: string, props: object) => target.dispatchEvent(Object.assign(new Event(type), props))

  it('are read again after a storage event and after a return from the history, not otherwise', () => {
    const target = new EventTarget()
    vi.stubGlobal('window', target)
    const changed = vi.fn()
    const stop = onOtherTab(['shadows'], changed)
    fire(target, 'storage', { key: 'bandkante:lens' })
    // the first load is no return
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
