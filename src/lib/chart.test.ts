import { describe, expect, it } from 'vitest'

import { chartLayout, curveUntil, decadeTicks, niceTicks, onAxisOf, type ChartSpec } from '@/lib/chart'
import { cv, DEFAULTS as C } from '@/lib/constants'
import { junctionU } from '@/lib/sims/common'

const spec = (patch: Partial<ChartSpec> = {}): ChartSpec => ({
  x: { label: 'x', min: 0, max: 10 },
  y: { label: 'y', min: 0, max: 100 },
  series: [{ x: [0, 5, 10], y: [0, 50, 100], color: 'fg' }],
  description: '',
  ...patch,
})
const layout = (patch?: Partial<ChartSpec>) => chartLayout(spec(patch), 260, 190)

describe('ticks of an axis', () => {
  it('stand at 1, 2 or 5 times a power of ten, with an exact 0', () => {
    expect(niceTicks(-1, 1)).toEqual([-1, -0.5, 0, 0.5, 1])
    expect(niceTicks(0, 70)).toEqual([0, 20, 40, 60])
    expect(niceTicks(3e-20, 9e-20).map((v) => v.toExponential(0))).toEqual(['4e-20', '6e-20', '8e-20'])
  })

  it('an axis without extent has one, without a finite end none', () => {
    expect(niceTicks(5, 5)).toEqual([5])
    expect(niceTicks(NaN, 5)).toEqual([])
  })

  it('of decades thin out on a long axis', () => {
    expect(decadeTicks(-1, 1).map((t) => t.text)).toEqual(['10⁻¹', '10⁰', '10¹'])
    expect(decadeTicks(0, 8).map((t) => t.v)).toEqual([0, 2, 4, 6, 8])
    expect(decadeTicks(-16, 0).map((t) => t.v)).toEqual([-16, -12, -8, -4, 0])
  })
})

describe('a shadow of another material', () => {
  const [si, gan] = [junctionU(cv(C, 'Wg', 'Si')), junctionU(cv(C, 'Wg', 'GaN'))]
  const at = (map: typeof si, U: number) => spec({ x: { label: 'U', min: -1, max: 1, map }, series: [{ x: [map.toS(U)], y: [1], color: 'fg' }], point: { x: map.toS(U), y: 1 } })

  it('stands at its real voltages on the axis of the chart', () => {
    const moved = onAxisOf(at(si, 0.5), { spec: at(gan, 0.5), color: '' }).spec
    expect(moved.series[0].x[0]).toBeCloseTo(si.toS(0.5))
    expect(moved.point!.x).toBeCloseTo(si.toS(0.5))
  })

  it('of the same scale stays as it is', () => {
    const shadow = { spec: at(si, 0.5), color: '' }
    expect(onAxisOf(at(si, 0), shadow)).toBe(shadow)
  })
})

describe('places in a chart', () => {
  it('the axes span the picture', () => {
    const { left, right, top, bottom, path } = layout()
    expect(path(spec().series[0])).toBe(`M${left}.0 ${bottom}.0L${(left + right) / 2}.0 ${(top + bottom) / 2}.0L${right}.0 ${top}.0`)
  })

  it('a curve is broken where it has no value, and on a logarithmic axis where it is not positive', () => {
    const y = [1, NaN, 10, 100]
    expect(layout().path({ x: [0, 3, 6, 9], y, color: 'fg' }).match(/M/g)).toHaveLength(2)
    const log = layout({ y: { label: 'y', log: true, min: 1, max: 100 } })
    expect(log.path({ x: [0, 3, 6, 9], y: [1, 0, 10, 100], color: 'fg' }).match(/M/g)).toHaveLength(2)
  })

  it('long numbers widen the margin, or they would stick out at the left', () => {
    expect(layout({ y: { label: 'y', min: -2e-20, max: 2e-20 } }).left).toBeGreaterThan(layout().left)
  })

  it('a point that a logarithmic axis cannot show stands at its bottom', () => {
    const { point, bottom } = layout({ y: { label: 'y', log: true, min: 1, max: 100 }, point: { x: 5, y: 0 } })
    expect(point).toMatchObject({ y: bottom, foot: bottom })
  })

  it('the point of a shadow outside the axes is left out', () => {
    const { shadowPoint } = layout()
    expect(shadowPoint({ x: 5, y: 50 })).not.toBeNull()
    expect(shadowPoint({ x: 15, y: 50 })).toBeNull()
    expect(shadowPoint(undefined)).toBeNull()
  })

  it('a guide outside the axis becomes text, and its text never leaves the picture', () => {
    const { guides, outside } = layout({ guides: [{ x: 9.9, text: 'U_DSsat' }, { x: 50, text: 'f_T' }, { x: NaN, text: '' }] })
    expect(guides.map((g) => g.text)).toEqual(['U_DSsat'])
    expect(guides[0].label.end).toBe(true)
    expect(outside.map((g) => g.text)).toEqual(['f_T'])
  })

  it('the legend names only curves in view', () => {
    const series = [
      { x: [0, 10], y: [10, 20], color: 'fg' as const, label: 'seen' },
      { x: [0, 10], y: [500, 900], color: 'el' as const, label: 'above' },
      { x: [0], y: [10], color: 'ho' as const, label: 'one sample' },
    ]
    expect(layout({ series }).legend.map((s) => s.label)).toEqual(['seen'])
  })
})

describe('the current over time', () => {
  const times = Float64Array.from([0, 1, 2, 3])
  const j = Float64Array.from([80, -2, -1, -0.5])

  it('is drawn up to the moment shown', () => {
    expect(curveUntil({ times, j, t: 1.5, ts: NaN })).toMatchObject({ x: [0, 1], y: [80, -2], end: 3 })
  })

  it('a forward current before the storage time does not flatten what follows', () => {
    expect(curveUntil({ times, j, t: 3, ts: 1 }).max).toBe(6)
    expect(curveUntil({ times, j, t: 3, ts: NaN }).max).toBe(80)
  })
})
