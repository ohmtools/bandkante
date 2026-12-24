import { describe, expect, it } from 'vitest'

import type { Palette } from '@/lib/draw/common'
import { drawMapCells, drawMapNames } from '@/lib/draw/map'
import { FORBIDDEN, NX, NY } from '@/lib/mapgrid'

const SIZE = { W: NX * 4, H: NY * 4, dpr: 1 }

/** What is drawn: calls with their numbers and the styles they are drawn in */
function drawing(draw: (ctx: CanvasRenderingContext2D, pal: Palette) => void) {
  const calls: { name: string; args: unknown[]; fill: unknown }[] = []
  const style: Record<string | symbol, unknown> = {}
  const ctx = new Proxy(style, {
    get: (_, name) => (name === 'measureText' ? (text: string) => ({ width: 6 * text.length }) : (...args: unknown[]) => void calls.push({ name: String(name), args, fill: style.fillStyle })),
  }) as unknown as CanvasRenderingContext2D
  const colors: Record<string, string> = { ring: '#111111', ho: '#222222', mutedFg: '#333333' }
  draw(ctx, new Proxy({}, { get: (_, key) => colors[String(key)] ?? '#000000' }) as Palette)
  const named = (name: string) => calls.filter((c) => c.name === name)
  return { calls, named }
}

/** Left half one case, right half another */
const halves = (left: string, right: string) => Array.from({ length: NX * NY }, (_, i) => (i % NX < 25 ? left : right))

describe('the picture of the map', () => {
  it('fills every cell that has a result and draws one border between two cases', () => {
    const { named } = drawing((ctx, pal) => drawMapCells(ctx, pal, SIZE, 'junction', halves('equilibrium', 'ideal')))
    expect(named('fillRect')).toHaveLength(NX * NY)
    const borders = named('lineTo').map((c) => c.args[0])
    expect(borders).toHaveLength(NY)
    expect(new Set(borders)).toEqual(new Set([25 * 4]))
  })

  it('a breakdown by avalanche is hatched', () => {
    const { named } = drawing((ctx, pal) => drawMapCells(ctx, pal, SIZE, 'junction', halves('avalanche', 'avalanche')))
    expect(named('lineTo')).toHaveLength(NX * NY)
  })

  it('what cannot be simulated stays empty under its hatching, cells still being computed too', () => {
    const { named } = drawing((ctx, pal) => drawMapCells(ctx, pal, SIZE, 'junction', halves(FORBIDDEN, '')))
    expect(named('fillRect')).toHaveLength(0)
    expect(named('clip')).toHaveLength(25 * NY)
  })

  it('writes each name into its area, and leaves it there while the point does not cover it', () => {
    const cells = halves('equilibrium', 'ideal')
    const point = { x: 5, y: 5, r: 9 }
    let spots: ReturnType<typeof drawMapNames> = []
    const { named } = drawing((ctx, pal) => {
      spots = drawMapNames(ctx, pal, SIZE, cells, (key) => key.slice(0, 5), point, [])
    })
    expect(named('fillText').map((c) => c.args[0]).sort()).toEqual(['equil', 'ideal'])
    expect(spots.find((s) => s.key === 'equilibrium')!.x).toBeLessThan(25 * 4)
    drawing((ctx, pal) => expect(drawMapNames(ctx, pal, SIZE, cells, (key) => key.slice(0, 5), { ...point, y: 8 }, spots)).toEqual(spots))
  })
})
