import { formatTrim, plainSub, superscript } from '@/lib/format'
import type { VoltageMap } from '@/lib/sims/common'

export type Series = {
  x: number[]
  y: number[]
  color: 'fg' | 'el' | 'ho' | 'fermi' | 'field' | 'lime' | 'ring' | 'red'
  width?: number
  dashed?: boolean
  label?: string
}

export type Axis = {
  label: string
  log?: boolean
  ticks?: { v: number; text: string }[]
  min?: number
  max?: number
  /** Where the scale depends on the material: a shadow of another one is moved to the same voltages. */
  map?: VoltageMap
}

export type ChartSpec = {
  x: Axis
  y: Axis
  series: Series[]
  point?: { x: number; y: number }
  ghostPoint?: { x: number; y: number } | null
  bars?: { label: string; v: number; color: Series['color']; highlight?: boolean }[]
  /** `bottom`: the text stands below, where a falling curve leaves room */
  guides?: { x?: number; y?: number; text: string; bottom?: boolean }[]
  note?: string
  description: string
  scaleToggle?: boolean
}

export type ChartShadow = { spec: ChartSpec; color: string }

/** A shadow whose voltage axis has another scale, at its real voltages on the axis of `spec` */
export function onAxisOf(spec: ChartSpec, sh: ChartShadow): ChartShadow {
  const [to, from] = [spec.x.map, sh.spec.x.map]
  if (!to || !from || (to.min === from.min && to.max === from.max)) return sh
  const move = (x: number) => to.toAxis(from.toU(x))
  const { series, point } = sh.spec
  return { ...sh, spec: { ...sh.spec, series: series.map((s) => ({ ...s, x: s.x.map(move) })), point: point && { ...point, x: move(point.x) } } }
}

export function niceTicks(lo: number, hi: number, n = 4): number[] {
  const span = hi - lo
  if (!(span > 0) || !Number.isFinite(span)) return Number.isFinite(lo) ? [lo] : []
  const raw = span / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * step; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v)
  return out
}

type Tick = { v: number; text: string }

/** `lo` and `hi` as powers of ten */
export function decadeTicks(lo: number, hi: number): Tick[] {
  const span = hi - lo
  const step = span > 12 ? 4 : span > 6 ? 2 : 1
  const out: Tick[] = []
  for (let d = Math.ceil(lo / step) * step; d <= hi; d += step) out.push({ v: d, text: `10${superscript(d)}` })
  return out
}

/** px per character of the numbers (mono, 11 px) */
const CHARACTER = 6.6

const PAD = { right: 8, top: 22, bottom: 38 }

type Guide = NonNullable<ChartSpec['guides']>[number]

/** Where everything of a chart stands in a picture of `W` by `H` px */
export function chartLayout(spec: ChartSpec, W: number, H: number) {
  const xs = spec.series.flatMap((s) => s.x)
  const ys = spec.series.flatMap((s) => s.y).filter((v) => Number.isFinite(v))
  const xLog = !!spec.x.log
  const yLog = !!spec.y.log
  const tx = (v: number) => (xLog ? Math.log10(Math.max(v, 1e-300)) : v)
  const ty = (v: number) => (yLog ? Math.log10(Math.max(Math.abs(v), 1e-300)) : v)
  let x0 = spec.x.min ?? (xs.length ? Math.min(...xs) : 0)
  let x1 = spec.x.max ?? (xs.length ? Math.max(...xs) : 1)
  let y0 = spec.y.min ?? (ys.length ? Math.min(...ys) : 0)
  let y1 = spec.y.max ?? (ys.length ? Math.max(...ys) : 1)
  if (spec.point && !(yLog && spec.point.y <= 0)) {
    y0 = Math.min(y0, spec.point.y)
    y1 = Math.max(y1, spec.point.y)
  }
  if (spec.bars) {
    x0 = 0
    x1 = spec.bars.length
    y0 = spec.y.min ?? 0
    y1 = spec.y.max ?? Math.max(...spec.bars.map((b) => b.v)) * 1.1
  }
  const X0 = tx(x0)
  let X1 = tx(x1)
  let Y0 = ty(y0)
  let Y1 = ty(y1)
  if (yLog) {
    Y0 = Math.floor(Math.max(Y0, Y1 - 16))
    Y1 = Math.ceil(Y1)
  } else if (spec.y.min === undefined || spec.y.max === undefined) {
    const pad = (Y1 - Y0) * 0.06 || 1
    if (spec.y.min === undefined) Y0 -= Y0 === 0 ? 0 : pad
    if (spec.y.max === undefined) Y1 += pad
    if (Y0 > 0 && spec.y.min === undefined) Y0 = Math.min(0, Y0)
  }
  // Relative: currents around 10⁻²⁰ A have a curve, too.
  const flat = (a: number, b: number) => !(b - a > 1e-9 * Math.max(Math.abs(a), Math.abs(b)))
  if (flat(X0, X1)) X1 = X0 + (xLog ? 1 : Math.abs(X0) || 1)
  if (flat(Y0, Y1)) Y1 = Y0 + (yLog ? 1 : Math.abs(Y0) || 1)

  const linearTicks = (lo: number, hi: number) => niceTicks(lo, hi).map((v) => ({ v, text: formatTrim(v) }))
  const xTicks = spec.x.ticks ?? (xLog ? decadeTicks(X0, X1) : linearTicks(X0, X1))
  const yTicks = yLog ? decadeTicks(Y0, Y1) : linearTicks(Y0, Y1)
  // −2·10⁻²⁰ is wider than the margin.
  const left = yLog ? 44 : Math.max(44, ...yTicks.map((t) => CHARACTER * t.text.length + 4))
  const right = W - PAD.right
  const { top } = PAD
  const bottom = H - PAD.bottom
  const px = (v: number) => left + ((tx(v) - X0) / (X1 - X0)) * (right - left)
  const py = (v: number) => top + (1 - (ty(v) - Y0) / (Y1 - Y0)) * (bottom - top)

  const path = (s: Series) => {
    let d = ''
    let pen = false
    for (let i = 0; i < s.x.length; i++) {
      const vx = s.x[i]
      const vy = s.y[i]
      if (!Number.isFinite(vy) || (yLog && vy <= 0)) {
        pen = false
        continue
      }
      const X = px(vx)
      // SVG cannot take arbitrary numbers. Clamped far outside, not at the edge, where the curve would go
      // on as a horizontal line.
      const Y = Math.min(9 * H, Math.max(-9 * H, py(vy)))
      d += `${pen ? 'L' : 'M'}${X.toFixed(1)} ${Y.toFixed(1)}`
      pen = true
    }
    return d
  }

  const zeroY = !yLog && Y0 < 0 && Y1 > 0 ? py(0) : null
  const zeroX = !xLog && X0 < 0 && X1 > 0 && !spec.bars ? px(0) : null

  const allGuides = (spec.guides ?? []).filter((g) => Number.isFinite(g.x ?? g.y))
  const within = (g: Guide) => g.x === undefined || (tx(g.x) >= X0 && tx(g.x) <= X1)
  const inside = allGuides.filter(within)
  const guideLine = (g: Guide) => {
    const [xa, xb] = g.x === undefined ? [left, right] : [px(g.x), px(g.x)]
    const [ya, yb] = g.y === undefined ? [top, bottom] : [py(g.y), py(g.y)]
    return { x1: xa, x2: xb, y1: ya, y2: yb }
  }
  const guideText = (g: Guide, i: number) => {
    const w = CHARACTER * plainSub(g.text).length
    const X = g.x === undefined ? left : px(g.x)
    const end = g.x !== undefined && (g.bottom ? X - left > w + 8 : X > W * 0.6)
    // At the bottom it stands right of the line, or at the far left across it, if it would else reach
    // under the end of the falling curve.
    const start = !g.bottom ? Math.min(X + 4, W - w) : X + 4 + w <= left + 0.88 * (right - left) ? X + 4 : left + 4
    // Horizontal lines have their text at the left, where the bars are low.
    const y = g.y !== undefined ? py(g.y) - 4 : g.bottom ? bottom - 10 - (inside.length - 1 - i) * 16 : top + 10 + i * 16
    return { x: end ? X - 4 : start, y, end }
  }

  const barWidth = spec.bars ? (right - left) / spec.bars.length : 0

  const shownPoint = () => {
    const { point } = spec
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
    const belowLogAxis = yLog && (point.y <= 0 || ty(point.y) < Y0)
    return { x: px(point.x), y: belowLogAxis ? bottom : py(point.y), foot: zeroY ?? bottom }
  }

  return {
    left,
    right,
    top,
    bottom,
    xTicks: spec.bars ? [] : xTicks.map((t) => ({ at: px(xLog ? 10 ** t.v : t.v), text: t.text })),
    yTicks: yTicks.map((t) => ({ at: py(yLog ? 10 ** t.v : t.v), text: t.text })),
    zeroX,
    zeroY,
    path,
    bars: (spec.bars ?? []).map((b, i) => ({ ...b, x: left + i * barWidth + barWidth * 0.2, y: py(b.v), width: barWidth * 0.6 })),
    guides: inside.map((g, i) => ({ ...g, line: guideLine(g), label: guideText(g, i) })),
    /** Outside the axes (f_T of a slow transistor) a guide would cross the numbers: it becomes text below the chart */
    outside: allGuides.filter((g) => !within(g)),
    point: shownPoint(),
    /** The point of a shadow, `null` where it lies outside the axes */
    shadowPoint: (point: ChartSpec['point']) => {
      if (!point || (yLog && point.y <= 0)) return null
      const [x, y] = [px(point.x), py(point.y)]
      return x > left - 1 && x < right + 1 && y > top - 1 && y < bottom + 1 ? { x, y } : null
    },
    /** Only the curves in view: one may end at the limits at once or lie outside the axis */
    legend: spec.series.filter((s) => {
      const v = s.y.filter((y) => Number.isFinite(y) && !(yLog && y <= 0)).map(ty)
      return s.label && v.length > 1 && Math.min(...v) <= Y1 && Math.max(...v) >= Y0
    }),
  }
}

/** The samples up to the moment shown. After a storage time the forward current at the start would flatten everything after it: `top` cuts it off */
export function curveUntil({ times, j, t, ts }: { times: Float64Array; j: Float64Array; t: number; ts: number }) {
  const n = times.length
  const x: number[] = []
  const y: number[] = []
  // Every sample: the storage time can be shorter than a hundredth of the process.
  for (let i = 0; i < n && times[i] <= t; i++) {
    x.push(times[i])
    y.push(j[i])
  }
  const all = Array.from(j)
  const top = Number.isFinite(ts) ? Math.max(3 * Math.abs(Math.min(...all)), all[n - 1]) : Infinity
  return { x, y, end: times[n - 1], min: Math.min(0, ...all), max: Math.max(0, ...all.map((v) => Math.min(v, top))) }
}
