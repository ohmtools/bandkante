import { alpha, dashedV, drawDot, drawSymbol, MONO, polyline, type Palette } from '@/lib/draw/common'
import { hasCarriers, oneFermiLevel, type Frame, type FrameBlock } from '@/lib/frame'
import type { Dot } from '@/lib/particles'

export type ShadowLine = { frame: Frame; color: string }

export type LensAxes = {
  x: string
  y?: string
  rows?: readonly string[]
  /** second title (MOSFET across: the densities below) */
  y2?: string
  fmt: (v: number) => string
}

export type LensBase = {
  W: number
  H: number
  frame: Frame
  axes?: LensAxes
  shadows: readonly ShadowLine[]
  /** edges of the depletion zone in u */
  edges: number[]
  readhead: number | null
}

const TOP = 24
const BOTTOM = 18
const AXIS_FONT = '11px "Geist Variable", system-ui, sans-serif'
/** px between two numbers one below the other, at 12 px font size */
const TICK_GAP = 14
const AXIS_SUB = '9px "Geist Variable", system-ui, sans-serif'

/** Too long for the room, only the part before the comma is drawn, never a cut title */
export function axisText(ctx: CanvasRenderingContext2D, pal: Palette, full: string, x: number, y: number, align: 'left' | 'right' = 'left', end?: number) {
  const scale = ctx.getTransform?.()?.a || 1
  const cssW = ctx.canvas?.width ? ctx.canvas.width / scale : Infinity
  const room = align === 'right' ? x - 4 : (end ?? cssW) - x - 4
  const short = full.split(',')[0]
  const text = short !== full && textWidth(ctx, full) > room ? short : full
  const parts = axisParts(text)
  const width = parts.reduce((a, q) => {
    ctx.font = q.sub ? AXIS_SUB : AXIS_FONT
    return a + ctx.measureText(q.t).width
  }, 0)
  let cx = align === 'right' ? x - width : x
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = alpha(pal.card, 0.8)
  ctx.fillRect(cx - 2, y - 10, width + 4, 14)
  ctx.fillStyle = pal.mutedFg
  for (const q of parts) {
    ctx.font = q.sub ? AXIS_SUB : AXIS_FONT
    ctx.fillText(q.t, cx, q.sub ? y + 3 : y)
    cx += ctx.measureText(q.t).width
  }
  ctx.restore()
}

function textWidth(ctx: CanvasRenderingContext2D, text: string): number {
  return axisParts(text).reduce((a, q) => {
    ctx.font = q.sub ? AXIS_SUB : AXIS_FONT
    return a + ctx.measureText(q.t).width
  }, 0)
}

function axisParts(text: string): { t: string; sub: boolean }[] {
  const parts: { t: string; sub: boolean }[] = []
  const re = /_([A-Za-z0-9]+)/g
  let last = 0
  for (let mt = re.exec(text); mt; mt = re.exec(text)) {
    if (mt.index > last) parts.push({ t: text.slice(last, mt.index), sub: false })
    parts.push({ t: mt[1], sub: true })
    last = mt.index + mt[0].length
  }
  if (last < text.length) parts.push({ t: text.slice(last), sub: false })
  return parts
}

/** `later` takes the numbers, to be drawn over the curves */
function rightTicks(ctx: CanvasRenderingContext2D, pal: Palette, W: number, lo: number, hi: number, y: (v: number) => number, fmt: (v: number) => string, ref = 0, later?: { text: string; y: number }[]) {
  const span = hi - lo
  const raw = Math.max(span / 4, (TICK_GAP * span) / Math.abs(y(lo) - y(hi)))
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? raw
  if (!Number.isFinite(ref)) ref = 0
  if (!(step > 0) || !Number.isFinite(step) || !Number.isFinite(lo) || !Number.isFinite(hi)) return
  ctx.save()
  ctx.font = MONO
  ctx.textAlign = 'right'
  ctx.fillStyle = pal.hour
  for (let v = Math.ceil((lo - ref) / step) * step; v <= hi - ref + 1e-9; v += step) {
    const yy = y(v + ref)
    if (yy < TOP - 2 || yy > 9999) continue
    ctx.strokeStyle = pal.grid
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, Math.round(yy) + 0.5)
    ctx.lineTo(W, Math.round(yy) + 0.5)
    ctx.stroke()
    const text = fmt(Math.abs(v) < step * 1e-6 ? 0 : v)
    if (later) later.push({ text, y: yy })
    else ctx.fillText(text, W - 4, yy - 3)
  }
  ctx.restore()
}

function tickText(ctx: CanvasRenderingContext2D, pal: Palette, text: string, x: number, y: number) {
  ctx.save()
  ctx.font = MONO
  ctx.textAlign = 'right'
  const w = ctx.measureText(text).width
  ctx.fillStyle = alpha(pal.card, 0.8)
  ctx.fillRect(x - w - 2, y - 10, w + 4, 13)
  ctx.fillStyle = pal.hour
  ctx.fillText(text, x, y)
  ctx.restore()
}

function axisTitles(ctx: CanvasRenderingContext2D, pal: Palette, b: LensBase) {
  if (!b.axes) return
  if (b.axes.y) axisText(ctx, pal, b.axes.y, 6, 14)
  axisText(ctx, pal, b.axes.x, b.W - 6, b.H - 5, 'right')
}

function xs(frame: Frame, W: number): Float64Array {
  return frame.u.map((u) => u * W)
}

/** of the finite values, else ∞ and −∞ */
function extent(arrs: ArrayLike<number>[]): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const a of arrs) for (let i = 0; i < a.length; i++) {
    const v = a[i]
    if (!Number.isFinite(v)) continue
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  return [lo, hi]
}

function range(arrs: ArrayLike<number>[], padFrac = 0.08): [number, number] {
  let [lo, hi] = extent(arrs)
  if (!Number.isFinite(lo)) return [0, 1]
  if (hi - lo < 1e-9) {
    lo -= 0.5
    hi += 0.5
  }
  const pad = (hi - lo) * padFrac
  return [lo - pad, hi + pad]
}

function frameEdges(ctx: CanvasRenderingContext2D, pal: Palette, b: LensBase) {
  for (const e of b.edges) dashedV(ctx, pal.ring, e * b.W, 0, b.H)
  if (b.readhead !== null) {
    ctx.strokeStyle = pal.red
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(b.readhead * b.W, 0)
    ctx.lineTo(b.readhead * b.W, b.H)
    ctx.stroke()
  }
}

export type BandsScene = LensBase & {
  dots: Dot[]
  levels?: { donor?: number; acceptor?: number }
  /** energy scale in eV, else from the curves */
  fixed?: [number, number]
  labelX?: number
}

export function drawBands(ctx: CanvasRenderingContext2D, pal: Palette, sc: BandsScene) {
  const { W, H, frame } = sc
  ctx.clearRect(0, 0, W, H)
  const X = xs(frame, W)
  const [lo, hi] = sc.fixed ?? range([frame.WL, frame.WV, frame.WFn, frame.WFp, ...sc.shadows.flatMap((sh) => [sh.frame.WL, sh.frame.WV])], 0.12)
  const y = (W_: number) => TOP + (1 - (W_ - lo) / (hi - lo)) * (H - TOP - BOTTOM)
  const numbers: { text: string; y: number }[] = []
  if (sc.axes) rightTicks(ctx, pal, W, lo, hi, y, sc.axes.fmt, frame.WFn[0], numbers)
  frameEdges(ctx, pal, sc)
  const metalEnd = (f: Frame) => f.zones.reduce((e, z) => (z.kind === 'metal' ? Math.max(e, z.u1) : e), 0)
  const firstOutside = (f: Frame) => {
    const e = metalEnd(f)
    const i = f.u.findIndex((u) => u >= e)
    return i < 0 ? 0 : i
  }
  const bandLine = (f: Frame, FX: ArrayLike<number>, arr: Float64Array) => {
    polyline(ctx, FX, arr.map(y), firstOutside(f))
    ctx.stroke()
  }
  const mEnd = metalEnd(frame)
  if (mEnd > 0) {
    const yF = y(frame.WFn[0])
    ctx.fillStyle = alpha(pal.ring, 0.3)
    ctx.fillRect(0, yF, mEnd * W, Math.max(0, H - BOTTOM - yF))
  }
  for (const sh of sc.shadows) {
    ctx.strokeStyle = sh.color
    ctx.lineWidth = 1.5
    const SX = xs(sh.frame, W)
    for (const arr of [sh.frame.WL, sh.frame.WV]) bandLine(sh.frame, SX, arr)
  }
  if (sc.levels) {
    ctx.save()
    ctx.setLineDash([2, 4])
    ctx.lineWidth = 1
    if (sc.levels.donor !== undefined) {
      ctx.strokeStyle = pal.ho
      polyline(ctx, X, frame.WL.map((v) => y(v - (sc.levels?.donor ?? 0))))
      ctx.stroke()
    }
    if (sc.levels.acceptor !== undefined) {
      ctx.strokeStyle = pal.el
      polyline(ctx, X, frame.WV.map((v) => y(v + (sc.levels?.acceptor ?? 0))))
      ctx.stroke()
    }
    ctx.restore()
  }
  ctx.save()
  ctx.strokeStyle = pal.fermi
  ctx.lineWidth = 2
  ctx.setLineDash([6, 4])
  const same = oneFermiLevel(frame)
  polyline(ctx, X, frame.WFn.map(y))
  ctx.stroke()
  if (!same) {
    polyline(ctx, X, frame.WFp.map(y))
    ctx.stroke()
  }
  ctx.restore()
  ctx.strokeStyle = pal.fg
  ctx.lineWidth = 2
  bandLine(frame, X, frame.WL)
  bandLine(frame, X, frame.WV)
  const N = frame.u.length
  for (const d of sc.dots) {
    const i = Math.min(N - 1, Math.max(0, Math.round(d.u * (N - 1))))
    const yy = d.kind === 'e' ? y(frame.WL[i]) - 5 - d.v * 9 : y(frame.WV[i]) + 5 + d.v * 9
    drawDot(ctx, pal, d.kind, d.u * W, yy, 6, d.alpha)
  }
  const lx = Math.max(sc.labelX ?? 6, mEnd > 0 ? mEnd * W + 6 : 0)
  const li = Math.min(N - 1, Math.round((lx / W) * (N - 1)) + 2)
  drawSymbol(ctx, pal.mutedFg, 'W_L', lx, y(frame.WL[li]) - 8)
  drawSymbol(ctx, pal.mutedFg, 'W_V', lx, y(frame.WV[li]) + 18)
  const fx = sc.axes ? W - 40 : W - 6
  const fi = Math.round(((fx - 10) / W) * (N - 1))
  const halo = alpha(pal.card, 0.85)
  const bands = [y(frame.WL[fi]), y(frame.WV[fi])]
  const [yn, yp] = [y(frame.WFn[fi]), y(frame.WFp[fi])]
  const struck = (lines: readonly number[], base: number, own = base) => lines.some((l) => l > Math.min(base - 11, own) && l < Math.max(base + 5, own))
  // On the other side of its own line where a band runs through the text, but never beyond a band: without room only the halo helps.
  const side = (own: number, first: number, other: number, lines: readonly number[]) =>
    struck(lines, own + first) && !struck(lines, own + other, own) && own + other + 5 < H - BOTTOM ? own + other : own + first
  const apart = Math.abs(yn - yp) > 3
  const bn = side(yn, -6, 16, apart ? [...bands, yp] : bands)
  const bp = side(yp, 16, -6, apart ? [...bands, yn] : bands)
  // the violet of the line is too weak for text (contrast below 4.5 : 1)
  drawSymbol(ctx, pal.mutedFg, same ? 'W_F' : 'W_Fn', !same && Math.abs(bn - bp) < 16 ? fx - 32 : fx, bn, 'right', { halo })
  if (!same) drawSymbol(ctx, pal.mutedFg, 'W_Fp', fx, bp, 'right', { halo })
  ctx.save()
  ctx.font = MONO
  ctx.textAlign = 'right'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.strokeStyle = halo
  ctx.fillStyle = pal.hour
  const roomBelow = numbers.length < 2 || Math.abs(numbers[0].y - numbers[1].y) >= 2 * TICK_GAP
  for (const q of numbers) {
    const base = roomBelow ? side(q.y, -3, 12, [y(frame.WL[N - 1]), y(frame.WV[N - 1])]) : q.y - 3
    ctx.strokeText(q.text, W - 4, base)
    ctx.fillText(q.text, W - 4, base)
  }
  ctx.restore()
  if (sc.axes?.y) axisText(ctx, pal, sc.axes.y, sc.labelX ?? 6, 14)
  if (sc.axes) axisText(ctx, pal, sc.axes.x, W - 6, H - 5, 'right')
}

export type FieldScene = LensBase & {
  labels: { rho: string; E: string; phi: string }
  /** per row: from the unit of the frame to the unit of the title (V/cm → kV/cm) */
  rowScale?: [number, number, number]
}

type Curve = { u: Float64Array; v: Float64Array }

/** E as a polyline: over the blocks of space charge, where the peak at the junction is exactly |E|max, and in the neutral regions between them as on the grid (0 without j·R) */
export function fieldCurve(f: Frame): Curve {
  if (!f.blocks) return { u: f.u, v: f.E }
  const u: number[] = []
  const v: number[] = []
  const put = (uu: number, vv: number) => {
    u.push(uu)
    v.push(vv)
  }
  let end = 0
  const neutral = (to: number) => {
    const inside = Array.from(f.u.keys()).filter((i) => f.u[i] > end + 1e-9 && f.u[i] < to - 1e-9)
    put(end, inside.length ? f.E[inside[0]] : 0)
    for (const i of inside) put(f.u[i], f.E[i])
    put(to, inside.length ? f.E[inside[inside.length - 1]] : 0)
  }
  for (const b of f.blocks) {
    if (b.u0 > end + 1e-9) neutral(b.u0)
    put(b.u0, b.E0)
    put(b.u1, b.E1)
    end = b.u1
  }
  if (end < 1 - 1e-9) neutral(1)
  return { u: Float64Array.from(u), v: Float64Array.from(v) }
}

/** In px, at least 1.5 wide: the heavily doped side is often a thousand times narrower; it stays at the junction and grows outwards */
function boxX(blocks: readonly FrameBlock[], i: number, W: number): [number, number] {
  const b = blocks[i]
  const x0 = b.u0 * W
  const x1 = b.u1 * W
  if (x1 - x0 >= 1.5) return [x0, x1]
  const next = blocks[i + 1]
  const junctionRight = !!next && next.rho * b.rho < 0 && next.u0 - b.u1 < 1e-9
  return junctionRight ? [x1 - 1.5, x1] : [x0, x0 + 1.5]
}

export function drawField(ctx: CanvasRenderingContext2D, pal: Palette, sc: FieldScene) {
  const { W, H, frame } = sc
  ctx.clearRect(0, 0, W, H)
  frameEdges(ctx, pal, sc)
  const band = (H - TOP - BOTTOM) / 3
  const rows = [TOP, TOP + band, TOP + 2 * band]
  const draw = (pick: (f: Frame) => Curve, row: number, color: string, fill: string | null, sym: string) => {
    const cur = pick(frame)
    const X = cur.u.map((u) => u * W)
    // no margin: the end of the scale is the maximum written beside it
    const [lo, hi] = range([cur.v, ...sc.shadows.map((sh) => pick(sh.frame).v), [0]], 0)
    const mag = Math.max(Math.abs(lo), Math.abs(hi))
    const y0 = row + band / 2
    const y = (v: number) => y0 - (v / mag) * (band / 2 - 4)
    ctx.strokeStyle = pal.border
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, Math.round(y0) + 0.5)
    ctx.lineTo(W, Math.round(y0) + 0.5)
    ctx.stroke()
    // before the curves: on a phone the title would hide the field of the emitter
    rowTitle(row, row === rows[1] ? 1 : 2, sym)
    for (const sh of sc.shadows) {
      ctx.strokeStyle = sh.color
      ctx.lineWidth = 1.5
      const s = pick(sh.frame)
      polyline(ctx, s.u.map((u) => u * W), s.v.map(y))
      ctx.stroke()
    }
    if (fill) {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(X[0], y0)
      for (let i = 0; i < X.length; i++) ctx.lineTo(X[i], y(cur.v[i]))
      ctx.lineTo(X[X.length - 1], y0)
      ctx.closePath()
      ctx.fill()
    }
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    polyline(ctx, X, cur.v.map(y))
    ctx.stroke()
    rowNumbers(row, row === rows[1] ? 1 : 2, mag)
  }
  const rowTitle = (row: number, k: number, sym: string) => {
    if (sc.axes?.rows?.[k]) axisText(ctx, pal, sc.axes.rows[k], 6, row + 12)
    else drawSymbol(ctx, pal.mutedFg, sym, 6, row + 14)
  }
  // in a low row only the numbers that do not overlap the one above
  const rowNumbers = (row: number, k: number, mag: number) => {
    if (!sc.axes?.rows?.[k]) return
    const y0 = row + band / 2
    const f = sc.rowScale?.[k] ?? 1
    tickText(ctx, pal, `+${sc.axes.fmt(mag * f)}`, W - 4, y0 - (band / 2 - 4) + 10)
    if (band - 20 >= 12) tickText(ctx, pal, `−${sc.axes.fmt(mag * f)}`, W - 4, y0 + (band / 2 - 4) - 2)
    if (band / 2 - 17 >= 12) tickText(ctx, pal, '0', W - 4, y0 - 3)
  }
  // shadows as outlines on top of the opaque areas, or a narrower or lower block would disappear
  const blocks = frame.blocks ?? []
  const [lo, hi] = range([[0], ...[frame, ...sc.shadows.map((sh) => sh.frame)].map((f) => (f.blocks ?? []).map((b) => b.rho))], 0)
  const mag = Math.max(Math.abs(lo), Math.abs(hi))
  const y0 = rows[0] + band / 2
  const boxH = (rho: number) => (rho / mag) * (band / 2 - 4)
  const outline = (bs: readonly FrameBlock[], color: (rho: number) => string) => {
    ctx.lineWidth = 1.5
    bs.forEach((b, i) => {
      const [x0, x1] = boxX(bs, i, W)
      const yt = y0 - boxH(b.rho)
      ctx.strokeStyle = color(b.rho)
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x0, yt)
      ctx.lineTo(x1, yt)
      ctx.lineTo(x1, y0)
      ctx.stroke()
    })
  }
  blocks.forEach((b, i) => {
    const [x0, x1] = boxX(blocks, i, W)
    const h = boxH(b.rho)
    ctx.fillStyle = b.rho > 0 ? pal.hoFill : pal.elFill
    ctx.fillRect(x0, Math.min(y0, y0 - h), x1 - x0, Math.abs(h))
  })
  ctx.strokeStyle = pal.border
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, Math.round(y0) + 0.5)
  ctx.lineTo(W, Math.round(y0) + 0.5)
  ctx.stroke()
  rowTitle(rows[0], 0, sc.labels.rho)
  rowNumbers(rows[0], 0, mag)
  // after the title, which would hide the narrow column of the emitter on a phone
  for (const sh of sc.shadows) outline(sh.frame.blocks ?? [], () => sh.color)
  outline(blocks, (rho) => (rho > 0 ? pal.ho : pal.el))
  draw(fieldCurve, rows[1], pal.field, alpha(pal.field, 0.15), sc.labels.E)
  draw((f) => ({ u: f.u, v: f.phi }), rows[2], pal.fg, null, sc.labels.phi)
  axisTitles(ctx, pal, { ...sc, axes: sc.axes ? { ...sc.axes, y: undefined } : undefined })
}

export type DensityScene = LensBase & {
  ni: number
  /** diffusion lengths as dimensions, in u */
  lengths?: { u: number; len: number; label: string; dir: 1 | -1 }[]
  /** carriers per dot */
  scale?: { e: string; h: string }
  min?: number
}

export function drawDensities(ctx: CanvasRenderingContext2D, pal: Palette, sc: DensityScene) {
  const { W, H, frame } = sc
  ctx.clearRect(0, 0, W, H)
  const X = xs(frame, W)
  const lg = (v: number) => Math.log10(Math.max(v, 1e-300))
  let hi = -Infinity
  let lo = Infinity
  for (const arr of [frame.n, frame.p]) for (const v of arr) {
    const l = lg(v)
    if (l > hi) hi = l
    if (l < lo) lo = l
  }
  const empty = !frame.n.some(hasCarriers) && !frame.p.some(hasCarriers)
  hi = empty ? 20 : Math.ceil(Math.max(hi, lg(sc.ni)) + 0.5)
  lo = Math.floor(Math.max(Math.min(lo, lg(sc.ni)) - 0.5, sc.min ?? hi - 22))
  // keeps n_i in view (GaN: 10⁻¹⁰ cm⁻³), over at most 30 decades
  if (sc.ni > 0 && lg(sc.ni) < lo + 0.5) lo = Math.max(Math.floor(lg(sc.ni) - 0.5), hi - 30)
  if (hi - lo < 4) lo = hi - 4
  const y = (v: number) => TOP + (1 - (lg(v) - lo) / (hi - lo)) * (H - TOP - BOTTOM)
  const line = (v: number) => (hasCarriers(v) ? y(v) : NaN)
  frameEdges(ctx, pal, sc)
  ctx.font = MONO
  ctx.fillStyle = pal.hour
  ctx.textAlign = 'right'
  const stepDec = hi - lo > 12 ? 4 : 2
  for (let d = Math.ceil(lo / stepDec) * stepDec; d <= hi; d += stepDec) {
    const yy = y(10 ** d)
    ctx.strokeStyle = pal.grid
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, Math.round(yy) + 0.5)
    ctx.lineTo(W, Math.round(yy) + 0.5)
    ctx.stroke()
    ctx.fillText(`10${sup(d)}`, W - 4, yy - 3)
  }
  ctx.save()
  ctx.setLineDash([2, 4])
  ctx.strokeStyle = pal.ring
  ctx.lineWidth = 1
  if (sc.ni > 0) {
    const below = lg(sc.ni) < lo
    const yn = below ? H - BOTTOM : y(sc.ni)
    ctx.beginPath()
    ctx.moveTo(0, yn)
    ctx.lineTo(W, yn)
    ctx.stroke()
    drawSymbol(ctx, pal.mutedFg, 'n_i', W - (below ? 52 : 40), yn - 5, 'right')
    if (below) {
      ctx.font = '12px "Geist Variable", system-ui, sans-serif'
      ctx.fillText('↓', W - 48, yn - 5)
    }
  }
  ctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, TOP, W, H - TOP - BOTTOM)
  ctx.clip()
  for (const sh of sc.shadows) {
    ctx.strokeStyle = sh.color
    ctx.lineWidth = 1.5
    const SX = xs(sh.frame, W)
    polyline(ctx, SX, sh.frame.n.map(line))
    ctx.stroke()
    polyline(ctx, SX, sh.frame.p.map(line))
    ctx.stroke()
  }
  ctx.lineWidth = 2
  ctx.strokeStyle = pal.el
  polyline(ctx, X, frame.n.map(line))
  ctx.stroke()
  ctx.strokeStyle = pal.ho
  polyline(ctx, X, frame.p.map(line))
  ctx.stroke()
  ctx.restore()
  const inside = (yy: number) => Math.min(H - BOTTOM, Math.max(TOP + 12, yy))
  // where a neutral region begins (not in the metal), the first one in which the line is in the picture
  const place = (own: Float64Array) =>
    frame.zones
      .filter((z) => z.kind !== 'metal' && z.kind !== 'rlz')
      .map((z) => frame.u.findIndex((u) => u >= z.u0) + 3)
      .find((i) => X[i] < W - 60 && line(own[i]) <= H - BOTTOM)
  // Far apart both names stand between the lines, else each on the outer side of its line.
  for (const [name, own, other] of [['n', frame.n, frame.p], ['p', frame.p, frame.n]] as const) {
    const i = place(own)
    if (i === undefined) continue
    const gap = y(other[i]) - y(own[i])
    const upper = gap === 0 ? name === 'n' : gap > 0
    const above = Math.abs(gap) > 34 ? !upper : upper
    // in the text colour for a contrast of 4.5 : 1
    drawSymbol(ctx, pal.fg, name, 6 + X[i] - X[3], inside(y(own[i]) + (above ? -6 : 16)))
  }
  for (const l of sc.lengths ?? []) {
    const x0 = l.u * W
    const x1 = Math.max(4, Math.min(W - 4, x0 + l.dir * l.len * W))
    const yy = H - BOTTOM - 4
    ctx.strokeStyle = pal.mutedFg
    ctx.fillStyle = pal.mutedFg
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x0, yy - 4)
    ctx.lineTo(x0, yy + 4)
    ctx.moveTo(x0, yy)
    ctx.lineTo(x1, yy)
    ctx.moveTo(x1, yy - 4)
    ctx.lineTo(x1, yy + 4)
    ctx.stroke()
    drawSymbol(ctx, pal.mutedFg, l.label, (x0 + x1) / 2 - 6, yy - 5)
  }
  axisTitles(ctx, pal, sc)
}

function sup(n: number): string {
  const m: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }
  return String(n)
    .split('')
    .map((c) => m[c] ?? c)
    .join('')
}

export type CurrentsScene = LensBase & {
  /** ① to ④ relative to the emitter current; base in u */
  parts: { one: number; two: number; three: number; four: number }
  base: [number, number]
  labels: [string, string, string, string]
  pnp?: boolean
  /** inverse operation: the collector injects, the picture is mirrored */
  reversed?: boolean
}

export function drawCurrents(ctx: CanvasRenderingContext2D, pal: Palette, sc: CurrentsScene) {
  const { W, H } = sc
  ctx.clearRect(0, 0, W, H)
  frameEdges(ctx, pal, sc)
  const yMid = H * 0.42
  const roomBelow = H * 0.18
  // one scale for all four, else equal currents would look unequal
  const scale = Math.min((H * 0.5) / Math.max(1e-9, sc.parts.one + sc.parts.two + sc.parts.three), roomBelow / Math.max(1e-9, sc.parts.two, sc.parts.four))
  const t1 = Math.max(3, sc.parts.one * scale)
  const t2 = Math.max(3, sc.parts.two * scale)
  const t3 = Math.max(3, sc.parts.three * scale)
  const t4 = Math.max(3, sc.parts.four * scale)
  const rev = !!sc.reversed
  const [b0, b1] = (rev ? [1 - sc.base[1], 1 - sc.base[0]] : sc.base).map((u) => u * W)
  const bm = (b0 + b1) / 2
  ctx.save()
  if (rev) {
    ctx.translate(W, 0)
    ctx.scale(-1, 1)
  }
  const [major, minor] = sc.pnp ? [pal.ho, pal.el] : [pal.el, pal.ho]
  ctx.fillStyle = alpha(major, 0.35)
  ctx.beginPath()
  ctx.moveTo(0, yMid - (t1 + t3) / 2)
  ctx.lineTo(b0, yMid - (t1 + t3) / 2)
  ctx.bezierCurveTo(bm, yMid - (t1 + t3) / 2, bm, yMid - t1 / 2, b1, yMid - t1 / 2)
  ctx.lineTo(W, yMid - t1 / 2)
  ctx.lineTo(W, yMid + t1 / 2)
  ctx.lineTo(b1, yMid + t1 / 2)
  ctx.lineTo(b0, yMid + t1 / 2)
  ctx.lineTo(b0, yMid + (t1 + t3) / 2)
  ctx.lineTo(0, yMid + (t1 + t3) / 2)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = alpha(pal.fermi, 0.4)
  ctx.beginPath()
  ctx.moveTo(b0, yMid + t1 / 2)
  ctx.bezierCurveTo(bm, yMid + t1 / 2, bm - t3 / 2, H * 0.75, bm - t3 / 2, H)
  ctx.lineTo(bm + t3 / 2, H)
  ctx.bezierCurveTo(bm + t3 / 2, H * 0.75, bm + t3, yMid + t1 / 2 + t3, b0, yMid + (t1 + t3) / 2)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = alpha(minor, 0.4)
  ctx.beginPath()
  ctx.moveTo(bm - t3 / 2 - 4 - t2, H)
  ctx.bezierCurveTo(bm - t3 / 2 - 4 - t2, H * 0.82, b0 * 0.6, H * 0.8, 0, H * 0.8)
  ctx.lineTo(0, H * 0.8 + t2)
  ctx.bezierCurveTo(b0 * 0.6, H * 0.8 + t2, bm - t3 / 2 - 4, H * 0.86, bm - t3 / 2 - 4, H)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = alpha(pal.field, 0.4)
  ctx.beginPath()
  ctx.moveTo(b1 + 6, H)
  ctx.bezierCurveTo(b1 + 6, H * 0.85, b1 + 30, H * 0.8, W, H * 0.8)
  ctx.lineTo(W, H * 0.8 + t4)
  ctx.bezierCurveTo(b1 + 30, H * 0.8 + t4, b1 + 6 + t4, H * 0.86, b1 + 6 + t4, H)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  const mx = (x: number) => (rev ? W - x : x)
  const side = (a: CanvasTextAlign): CanvasTextAlign => (!rev ? a : a === 'left' ? 'right' : a === 'right' ? 'left' : a)
  ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
  ctx.fillStyle = pal.fg
  ctx.textAlign = side('left')
  ctx.fillText(sc.labels[0], mx(8), yMid - (t1 + t3) / 2 - 6)
  ctx.fillText(sc.labels[1], mx(8), H * 0.8 - 6)
  ctx.textAlign = 'center'
  ctx.fillText(sc.labels[2], mx(bm + t3 + 14), H * 0.7)
  ctx.textAlign = side('right')
  ctx.fillText(sc.labels[3], mx(W - 8), H * 0.8 - 6)
  axisTitles(ctx, pal, sc)
}

export type CrossScene = {
  W: number
  H: number
  /** depth in cm, energies in eV */
  y: Float64Array
  WL: Float64Array
  WV: Float64Array
  WFn: number
  WFgate: number
  Uox: number
  n: Float64Array
  p: Float64Array
  rho: Float64Array
  /** each band over its own depth, drawn over a common one */
  shadows: readonly { y: Float64Array; WL: Float64Array; WV: Float64Array; color: string }[]
  labels: { gate: string; oxide: string; substrate: string }
  axes?: LensAxes
}

export function drawCross(ctx: CanvasRenderingContext2D, pal: Palette, sc: CrossScene) {
  const { W, H } = sc
  ctx.clearRect(0, 0, W, H)
  const gateW = W * 0.1
  const oxW = W * 0.08
  const x0 = gateW + oxW
  // One depth for all: each cross-section is 3·w_d deep, so over its own depth every depletion zone would look equally wide.
  // A shallower one runs on to the edge with its last value (neutral region)
  const depth = Math.max(sc.y[sc.y.length - 1], ...sc.shadows.map((sh) => sh.y[sh.y.length - 1]))
  const across = (ys: Float64Array, arr: Float64Array, map: (v: number) => number) => {
    const last = map(arr[arr.length - 1])
    polyline(ctx, [...ys.map((yy) => x0 + (yy / depth) * (W - x0)), W], [...arr.map(map), last])
    ctx.stroke()
  }
  const top = H * 0.62
  // a positive gate attracts the electrons, so the energy in the oxide falls towards it
  const WLgate = sc.WL[0] - sc.Uox
  const [lo, hi] = range([sc.WL, sc.WV, [sc.WFn, sc.WFgate, 0, WLgate], ...sc.shadows.flatMap((sh) => [sh.WL, sh.WV])], 0.12)
  const ey = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (top - TOP - 8)
  ctx.fillStyle = alpha(pal.ring, 0.35)
  ctx.fillRect(0, 0, gateW, top)
  ctx.fillStyle = pal.card
  ctx.fillRect(gateW, 0, oxW, top)
  ctx.strokeStyle = pal.border
  ctx.strokeRect(gateW + 0.5, 0.5, oxW - 1, top - 1)
  ctx.save()
  ctx.strokeStyle = pal.fermi
  ctx.lineWidth = 2
  ctx.setLineDash([6, 4])
  ctx.beginPath()
  ctx.moveTo(4, ey(sc.WFgate))
  ctx.lineTo(gateW - 4, ey(sc.WFgate))
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x0, ey(0))
  ctx.lineTo(W, ey(0))
  ctx.stroke()
  if (Math.abs(sc.WFn) > 1e-3) {
    ctx.beginPath()
    ctx.moveTo(x0, ey(sc.WFn))
    ctx.lineTo(W, ey(sc.WFn))
    ctx.stroke()
  }
  ctx.restore()
  ctx.strokeStyle = pal.fg
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(gateW, ey(WLgate))
  ctx.lineTo(x0, ey(sc.WL[0]))
  ctx.stroke()
  for (const sh of sc.shadows) {
    ctx.strokeStyle = sh.color
    ctx.lineWidth = 1.5
    across(sh.y, sh.WL, ey)
    across(sh.y, sh.WV, ey)
  }
  ctx.strokeStyle = pal.fg
  ctx.lineWidth = 2
  across(sc.y, sc.WL, ey)
  across(sc.y, sc.WV, ey)
  drawSymbol(ctx, pal.mutedFg, 'W_L', W - (sc.axes ? 60 : 30), ey(sc.WL[sc.WL.length - 1]) - 6)
  drawSymbol(ctx, pal.mutedFg, 'W_V', W - (sc.axes ? 60 : 30), ey(sc.WV[sc.WV.length - 1]) + 16)
  if (sc.axes) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, 0, W - x0, top)
    ctx.clip()
    rightTicks(ctx, pal, W, lo, hi, ey, sc.axes.fmt, 0)
    ctx.restore()
    if (sc.axes.y) axisText(ctx, pal, sc.axes.y, x0 + 6, 14, 'left', W - 64)
  }
  const by = top + 8
  const bh = H - by - 6
  ctx.strokeStyle = pal.border
  ctx.strokeRect(x0 + 0.5, by + 0.5, W - x0 - 1, bh - 1)
  const lg = (v: number) => Math.log10(Math.max(v, 1))
  const [dl, dh] = range([sc.n.map(lg), sc.p.map(lg)], 0.05)
  const dy = (v: number) => by + 3 + (1 - (lg(v) - dl) / (dh - dl)) * (bh - 6)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = pal.el
  across(sc.y, sc.n, dy)
  ctx.strokeStyle = pal.ho
  across(sc.y, sc.p, dy)
  if (sc.axes) {
    ctx.font = MONO
    ctx.textAlign = 'right'
    ctx.fillStyle = pal.hour
    const stepDec = dh - dl > 12 ? 6 : dh - dl > 6 ? 3 : 1
    for (let d = Math.ceil(dl / stepDec) * stepDec; d <= dh; d += stepDec) {
      const yy = by + 3 + (1 - (d - dl) / (dh - dl)) * (bh - 6)
      const underTitle = yy < by + 24
      const besideDepthTitle = yy > by + bh - 18
      if (underTitle || besideDepthTitle) continue
      ctx.fillText(`10${sup(d)}`, W - 4, yy + 4)
    }
    if (sc.axes.y2) axisText(ctx, pal, sc.axes.y2, x0 + 6, by + 14)
    axisText(ctx, pal, sc.axes.x, W - 6, H - 10, 'right')
  }
  ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
  ctx.fillStyle = pal.mutedFg
  ctx.textAlign = 'center'
  if (ctx.measureText(sc.labels.gate).width <= gateW - 4) ctx.fillText(sc.labels.gate, gateW / 2, H - 8)
  if (ctx.measureText(sc.labels.oxide).width <= oxW - 4) ctx.fillText(sc.labels.oxide, gateW + oxW / 2, H - 8)
  ctx.textAlign = 'left'
  // in a low lens the name would lie on the bands
  if (top - 8 - TOP >= 60) ctx.fillText(sc.labels.substrate, x0 + 6, top - 6)
}

export type AlongScene = LensBase & {
  /** all over the channel: voltage U(x), charge Q_K(x), W_L at the surface */
  U: Float64Array
  Q: Float64Array
  WLs: Float64Array
  /** carriers of the channel, for the colour of Q_K */
  carrier: 'e' | 'h'
  /** smallest scale of Q_K in A·s/cm²: without a channel the charge lies on the zero line */
  Qmin: number
  ch0: number
  ch1: number
  shadowLines: readonly { U: ArrayLike<number>; Q: ArrayLike<number>; WLs: ArrayLike<number>; color: string }[]
  /** per row: to the unit of the title */
  rowScale?: [number, number, number]
  labels: { U: string; Q: string; W: string }
}

export function drawAlong(ctx: CanvasRenderingContext2D, pal: Palette, sc: AlongScene) {
  const { W, H } = sc
  ctx.clearRect(0, 0, W, H)
  frameEdges(ctx, pal, sc)
  const n = sc.U.length
  const X = Array.from({ length: n }, (_, i) => (sc.ch0 + ((sc.ch1 - sc.ch0) * i) / (n - 1)) * W)
  const band = (H - TOP - BOTTOM) / 3
  const row = (k: number) => TOP + k * band
  // Charge from 0, voltage and energy around their middle over at least 50 mV (V and eV), or with a flat channel the
  // numerical error of the surface potential would fill the row
  const plot = (arr: ArrayLike<number>, k: number, color: string, sym: string, pick: (l: AlongScene['shadowLines'][number]) => ArrayLike<number>, charge = false) => {
    const [min, max] = extent([arr, ...sc.shadowLines.map(pick)])
    if (!Number.isFinite(min)) return
    const mid = (min + max) / 2
    const half = 0.65 * Math.max(max - min, 0.05)
    const [lo, hi] = charge ? [0, 1.15 * Math.max(max, sc.Qmin)] : [mid - half, mid + half]
    const y = (v: number) => row(k) + 4 + (1 - (v - lo) / (hi - lo)) * (band - 8)
    // before the curves: on a phone the title would hide half the row
    if (sc.axes?.rows?.[k]) axisText(ctx, pal, sc.axes.rows[k], 6, row(k) + 12)
    else drawSymbol(ctx, pal.mutedFg, sym, 6, row(k) + 14)
    for (const sh of sc.shadowLines) {
      const a = pick(sh)
      const SX = Array.from({ length: a.length }, (_, i) => (sc.ch0 + ((sc.ch1 - sc.ch0) * i) / Math.max(1, a.length - 1)) * W)
      ctx.strokeStyle = sh.color
      ctx.lineWidth = 1.5
      polyline(ctx, SX, Array.from(a, y))
      ctx.stroke()
    }
    if (charge) {
      ctx.fillStyle = alpha(color, 0.2)
      ctx.beginPath()
      ctx.moveTo(X[0], y(lo))
      for (let i = 0; i < n; i++) ctx.lineTo(X[i], y(arr[i]))
      ctx.lineTo(X[n - 1], y(lo))
      ctx.closePath()
      ctx.fill()
    }
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    polyline(ctx, X, Array.from(arr, y))
    ctx.stroke()
    if (sc.axes?.rows?.[k]) {
      const f = sc.rowScale?.[k] ?? 1
      const at = (v: number) => Math.min(row(k + 1) - 6, Math.max(row(k) + 13, y(v) + 4))
      // a rounding remainder (U = 0 at the swapped source: 10⁻¹⁶ V) is 0
      const text = (v: number) => sc.axes!.fmt(Math.abs(v) < 1e-9 * (hi - lo) ? 0 : v * f)
      tickText(ctx, pal, text(max), W - 4, at(max))
      if (at(min) - at(max) >= 12 && text(min) !== text(max)) tickText(ctx, pal, text(min), W - 4, at(min))
    }
  }
  plot(sc.U, 0, pal.fg, sc.labels.U, (l) => l.U)
  plot(sc.Q, 1, sc.carrier === 'e' ? pal.el : pal.ho, sc.labels.Q, (l) => l.Q, true)
  plot(sc.WLs, 2, pal.fg, sc.labels.W, (l) => l.WLs)
  axisTitles(ctx, pal, { ...sc, axes: sc.axes ? { ...sc.axes, y: undefined } : undefined })
}

/** Occupancy f(W) times density of states, small on the left of the lens */
export function drawOccupancy(
  ctx: CanvasRenderingContext2D,
  pal: Palette,
  x0: number,
  y0: number,
  w: number,
  h: number,
  p: { Wg: number; eta: number; kT: number; lnN: number; lnP: number },
  title?: string,
) {
  ctx.fillStyle = alpha(pal.card, 0.92)
  ctx.strokeStyle = pal.border
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(x0, y0, w, h, 6)
  ctx.fill()
  ctx.stroke()
  const lo = -0.35 * p.Wg - 0.1
  const hi = 1.35 * p.Wg + 0.1
  const ey = (W_: number) => y0 + 6 + (1 - (W_ - lo) / (hi - lo)) * (h - 12)
  const ax = x0 + 8
  ctx.strokeStyle = pal.fg
  ctx.lineWidth = 1.5
  for (const lvl of [0, p.Wg]) {
    ctx.beginPath()
    ctx.moveTo(ax, ey(lvl))
    ctx.lineTo(x0 + w - 6, ey(lvl))
    ctx.stroke()
  }
  ctx.save()
  ctx.strokeStyle = pal.fermi
  ctx.setLineDash([4, 3])
  ctx.beginPath()
  ctx.moveTo(ax, ey(p.eta))
  ctx.lineTo(x0 + w - 6, ey(p.eta))
  ctx.stroke()
  ctx.restore()
  ctx.strokeStyle = pal.mutedFg
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 0; i <= 60; i++) {
    const W_ = lo + ((hi - lo) * i) / 60
    const f = 1 / (1 + Math.exp((W_ - p.eta) / Math.max(p.kT, 1e-4)))
    const x = ax + f * (w - 20)
    if (i === 0) ctx.moveTo(x, ey(W_))
    else ctx.lineTo(x, ey(W_))
  }
  ctx.stroke()
  // D(W)·f above W_L, D(W)·(1 − f) below W_V, normalised, as square root
  const area = (sign: 1 | -1, color: string) => {
    ctx.fillStyle = alpha(color, 0.5)
    ctx.beginPath()
    const edge = sign > 0 ? p.Wg : 0
    ctx.moveTo(ax, ey(edge))
    let peak = 0
    const vals: [number, number][] = []
    for (let i = 0; i <= 40; i++) {
      const d = (0.3 * p.Wg * i) / 40 + 1e-6
      const W_ = edge + sign * d
      const occ = sign > 0 ? 1 / (1 + Math.exp((W_ - p.eta) / p.kT)) : 1 / (1 + Math.exp((p.eta - W_) / p.kT))
      const v = Math.sqrt(d) * occ
      vals.push([W_, v])
      peak = Math.max(peak, v)
    }
    for (const [W_, v] of vals) ctx.lineTo(ax + (peak > 0 ? v / peak : 0) * (w - 24) * 0.9, ey(W_))
    ctx.lineTo(ax, ey(edge + sign * 0.3 * p.Wg))
    ctx.closePath()
    ctx.fill()
  }
  if (Number.isFinite(p.lnN)) area(1, pal.el)
  if (Number.isFinite(p.lnP)) area(-1, pal.ho)
  if (title) {
    if (textWidth(ctx, title) <= w - 8) axisText(ctx, pal, title, x0 + 4, y0 + 12)
    else drawSymbol(ctx, pal.mutedFg, 'f', x0 + w - 16, y0 + 16)
    ctx.font = MONO
    ctx.fillStyle = pal.hour
    ctx.textAlign = 'left'
    ctx.fillText('0', ax + 2, y0 + h - 4)
    ctx.textAlign = 'right'
    ctx.fillText('1', ax + (w - 20), y0 + h - 4)
  } else drawSymbol(ctx, pal.mutedFg, 'f', x0 + w - 16, y0 + 16)
}
