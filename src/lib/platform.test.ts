import { describe, expect, it } from 'vitest'

import { isIOS } from '@/lib/platform'

describe('the way to install the app', () => {
  it('is that of iOS on an iPad too, which reports itself as a Mac', () => {
    const [phone, mac] = ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)']
    expect(isIOS({ userAgent: phone, maxTouchPoints: 5 })).toBe(true)
    expect(isIOS({ userAgent: mac, maxTouchPoints: 5 })).toBe(true)
    expect(isIOS({ userAgent: mac, maxTouchPoints: 0 })).toBe(false)
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Linux; Android 16)', maxTouchPoints: 5 })).toBe(false)
  })
})
