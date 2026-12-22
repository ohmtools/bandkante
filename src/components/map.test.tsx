import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import type { Params, SimUI } from '@/sims/types'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function spokenPoints(locale: string) {
  vi.resetModules()
  vi.stubGlobal('navigator', { languages: [locale], platform: '', userAgent: '' })
  const { MapPanel } = await import('@/components/map')
  const { crystalUI } = await import('@/sims/crystal')
  const { junctionUI } = await import('@/sims/junction')
  const { bipolarUI } = await import('@/sims/bipolar')
  const { mosfetUI } = await import('@/sims/mosfet')
  const variants = [[crystalUI, {}], [junctionUI, {}], [bipolarUI, {}], [bipolarUI, { type: 'pnp' }], [mosfetUI, {}], [mosfetUI, { type: 'pfet' }]] as [SimUI<unknown>, Params][]
  return variants.flatMap(([ui, patch]) => {
    const params = { ...ui.initial, ...patch }
    const detected = ui.detect(ui.evaluate(params, C), C)
    return ui.mapPairs.map(([x, y]) => {
      const html = renderToStaticMarkup(createElement(MapPanel, { ui, axes: [x, y], setAxes: () => {}, params, setParams: () => {}, constants: C, detected }))
      return html.match(/aria-valuetext="([^"]*)"/)?.[1] ?? ''
    })
  })
}

describe('Map: the point for screen readers', () => {
  it.each(['de', 'en'])('names each axis without its unit, which the value already carries (%s)', async (locale) => {
    const spoken = await spokenPoints(locale)
    expect(spoken.length).toBeGreaterThan(10)
    expect(spoken.filter((text) => !/\d/.test(text) || / in /.test(text))).toEqual([])
    expect(spoken.some((text) => text.includes(locale === 'de' ? 'Basis-Emitter-Spannung' : 'Base-emitter voltage'))).toBe(true)
  })
})
