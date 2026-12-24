import { alpha, type Palette } from '@/lib/draw/common'
import { CASE_COLORS, cellEdges, FORBIDDEN, HATCHED, labelSpots, NX, NY, type Dot, type LabelSpot, type MapColor } from '@/lib/mapgrid'
import type { Sim } from '@/lib/sims'

/** `W` and `H` in CSS px, on a canvas of `dpr` device pixels each */
export type MapSize = { W: number; H: number; dpr: number }

const fillsOf = (pal: Palette): Record<MapColor, string> => ({
  neutral: alpha(pal.ring, 0.22),
  breakdown: alpha(pal.ho, 0.3),
  'strong breakdown': alpha(pal.ho, 0.45),
  lime: alpha(pal.lime, 0.24),
  'strong lime': alpha(pal.lime, 0.4),
  teal: alpha(pal.field, 0.26),
  'strong teal': alpha(pal.field, 0.48),
  violet: alpha(pal.fermi, 0.28),
  'strong violet': alpha(pal.fermi, 0.45),
  blue: alpha(pal.el, 0.28),
  'strong blue': alpha(pal.el, 0.45),
})

export function drawMapCells(ctx: CanvasRenderingContext2D, pal: Palette, { W, H, dpr }: MapSize, sim: Sim, cells: readonly string[]) {
  const xs = cellEdges(NX, Math.round(W * dpr)).map((x) => x / dpr)
  const ys = cellEdges(NY, Math.round(H * dpr)).map((y) => y / dpr)
  const fills = fillsOf(pal)
  const box = (i: number) => {
    const ix = i % NX
    const iy = Math.floor(i / NX)
    return { ix, iy, x0: xs[ix], x1: xs[ix + 1], y0: ys[NY - 1 - iy], y1: ys[NY - iy] }
  }
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
  }
  for (let i = 0; i < cells.length; i++) {
    const k = cells[i]
    if (!k) continue
    const { x0, x1, y0, y1 } = box(i)
    if (k === FORBIDDEN) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x0, y0, x1 - x0, y1 - y0)
      ctx.clip()
      ctx.strokeStyle = alpha(pal.mutedFg, 0.3)
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let d = -H; d < W; d += 7) {
        if (d + H < x0 - 1 || d > x1 + 1 + H) continue
        ctx.moveTo(d, H)
        ctx.lineTo(d + H, 0)
      }
      ctx.stroke()
      ctx.restore()
      continue
    }
    ctx.fillStyle = fills[CASE_COLORS[sim][k]]
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    if (HATCHED.has(k)) {
      ctx.strokeStyle = alpha(pal.ho, 0.5)
      line(x0, y1, x1, y0)
    }
  }
  ctx.strokeStyle = alpha(pal.fg, 0.35)
  ctx.lineWidth = 1
  for (let i = 0; i < cells.length; i++) {
    const { ix, iy, x0, x1, y0, y1 } = box(i)
    if (ix < NX - 1 && cells[i] !== cells[i + 1]) line(x1, y1, x1, y0)
    if (iy < NY - 1 && cells[i] !== cells[i + NX]) line(x0, y0, x1, y0)
  }
}

/** Writes the names of the areas around the `point`; returns their places, `before` for the next time */
export function drawMapNames(ctx: CanvasRenderingContext2D, pal: Palette, { W, H }: MapSize, cells: string[], name: (key: string) => string, point: Dot, before: LabelSpot[]): LabelSpot[] {
  ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const spots = labelSpots(cells, NX, NY, W / NX, H / NY, (k) => ctx.measureText(name(k)).width, 7, point, before)
  for (const spot of spots) {
    ctx.save()
    ctx.translate(spot.x, H - spot.y)
    if (spot.vertical) ctx.rotate(-Math.PI / 2)
    ctx.lineWidth = 3
    ctx.strokeStyle = pal.bg
    ctx.strokeText(name(spot.key), 0, 0)
    ctx.fillStyle = pal.fg
    ctx.fillText(name(spot.key), 0, 0)
    ctx.restore()
  }
  return spots
}
