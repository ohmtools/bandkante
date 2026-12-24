import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { GuidePanel, guideSteps } from '@/components/guide'
import { m } from '@/i18n'
import { DEFAULTS as C } from '@/lib/constants'
import { SIMS } from '@/lib/sims'

const shown = (sim: (typeof SIMS)[number], index: number, props: { compact?: boolean; showMeasurement?: () => void }) =>
  renderToStaticMarkup(
    createElement(GuidePanel, { sim, params: {}, apply: () => {}, constantsChanged: false, constants: C, initial: {}, index, setIndex: () => {}, edits: { current: 0 }, ...props }),
  ).includes(m.guideShowChart)

describe('the button for the chart of a step', () => {
  it('stands exactly in the steps that name a chart, or they would point at something not in view', () => {
    for (const sim of SIMS)
      for (const compact of [false, true])
        guideSteps(sim).forEach((step, i) => expect(shown(sim, i, { compact, showMeasurement: () => {} }), `${sim}.${step.key}`).toBe(step.chart !== undefined))
    expect(guideSteps('mosfet').find((s) => s.effect?.id === 'K5.2')?.chart).toBe('transfer')
  })

  it('is not there while the measurement is in view', () => {
    for (const sim of SIMS) guideSteps(sim).forEach((_, i) => expect(shown(sim, i, {})).toBe(false))
  })
})
