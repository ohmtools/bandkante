// Die Linse: ein Diagramm über derselben x-Achse wie das Bauelement (u · Breite). Bänder mit
// Quasi-Fermi-Niveaus und Trägern auf den Bandkanten, Feld und Ladung, Dichten logarithmisch. Ein
// Schatten (eingefrorene Einstellungen) liegt dünn in seiner Farbe darunter, mehrere übereinander.
import { alpha, dashedV, drawDot, drawSymbol, MONO, polyline, type Palette } from '@/lib/draw/common'
import type { Frame, FrameBlock } from '@/lib/frame'
import type { Dot } from '@/lib/particles'

/** Ein Schatten in der Linse: sein Bild und seine Farbe (Canvas-Farbe) */
export type ShadowLine = { frame: Frame; color: string }

/**
 * Beschriftung der Achsen (Texte kommen aus der Oberfläche): x unten rechts, y oben links, bei
 * Linsen mit Zeilen je Zeile ein Titel; Zahlen mit dem Dezimalzeichen der Sprache.
 */
export type LensAxes = {
  x: string
  y?: string
  rows?: readonly string[]
  /** zweiter Titel (MOSFET quer: die Dichten unten) */
  y2?: string
  fmt: (v: number) => string
}

export type LensBase = {
  W: number
  H: number
  frame: Frame
  axes?: LensAxes
  shadows: readonly ShadowLine[]
  /** Ränder der RLZ in u, gestrichelt durch die Linse */
  edges: number[]
  readhead: number | null
}

// Oben Platz für den Titel der y-Achse, unten für den der x-Achse
const TOP = 24
const BOTTOM = 18
const AXIS_FONT = '11px "Geist Variable", system-ui, sans-serif'
/** Abstand zweier Zahlen untereinander, bei 12 px Schrift */
const TICK_GAP = 14
const AXIS_SUB = '9px "Geist Variable", system-ui, sans-serif'

/** Achsentitel mit Indizes („Q_K“ → Q mit tiefgestelltem K), auf hellem Grund lesbar */
export function axisText(ctx: CanvasRenderingContext2D, pal: Palette, full: string, x: number, y: number, align: 'left' | 'right' = 'left', end?: number) {
  // Passt der Titel nicht bis zum Rand des Bilds (oder bis `end`), nur der Teil vor dem Komma
  // („Energie W in eV“): nie ein Titel, den der Rand abschneidet
  // die Breite des Bilds in CSS-Pixeln (ohne Canvas, etwa in Tests: keine Grenze)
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

/** Titel in Stücke: `_X` tiefgestellt */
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

/**
 * Zahlen an einer Achse rechts innen, dünne Gitterlinien; der Schritt lässt den Zahlen ihre Höhe
 * (in einer niedrigen Linse steht dann nur noch die 0)
 */
function rightTicks(ctx: CanvasRenderingContext2D, pal: Palette, W: number, lo: number, hi: number, y: (v: number) => number, fmt: (v: number) => string, ref = 0) {
  const span = hi - lo
  const raw = Math.max(span / 4, (TICK_GAP * span) / Math.abs(y(lo) - y(hi)))
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? raw
  // Ein unendlicher Bezug oder Schritt liefe ohne Ende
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
    ctx.fillText(fmt(Math.abs(v) < step * 1e-6 ? 0 : v), W - 4, yy - 3)
  }
  ctx.restore()
}

/** Zahl rechts an einer Achse, auf hellem Grund lesbar */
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

/** Kleinster und größter endlicher Wert (∞ und −∞, wenn es keinen gibt) */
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
  /** Störstellenniveaus (relativ zu W_L bzw. W_V), gepunktet */
  levels?: { donor?: number; acceptor?: number }
  /** Energieskala fest (sonst aus den Kurven) */
  fixed?: [number, number]
  /** Ort der Beschriftung W_L, W_V */
  labelX?: number
}

/** Bänder über x */
export function drawBands(ctx: CanvasRenderingContext2D, pal: Palette, sc: BandsScene) {
  const { W, H, frame } = sc
  ctx.clearRect(0, 0, W, H)
  const X = xs(frame, W)
  const [lo, hi] = sc.fixed ?? range([frame.WL, frame.WV, frame.WFn, frame.WFp, ...sc.shadows.flatMap((sh) => [sh.frame.WL, sh.frame.WV])], 0.12)
  const y = (W_: number) => TOP + (1 - (W_ - lo) / (hi - lo)) * (H - TOP - BOTTOM)
  // Zahlen der Energie, 0 beim Fermi-Niveau links
  if (sc.axes) rightTicks(ctx, pal, W, lo, hi, y, sc.axes.fmt, frame.WFn[0])
  frameEdges(ctx, pal, sc)
  // Ein Metall hat keine Bandlücke: dort keine Bandkanten, sondern die bis W_F gefüllten Zustände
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
  // Störstellenniveaus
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
  // Quasi-Fermi-Niveaus, violett gestrichelt; fallen sie zusammen, eine Linie
  ctx.save()
  ctx.strokeStyle = pal.fermi
  ctx.lineWidth = 2
  ctx.setLineDash([6, 4])
  const same = frame.WFn.every((v, i) => Math.abs(v - frame.WFp[i]) < 1e-3)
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
  // dieselben Teilchen auf den Bandkanten, an derselben Stelle x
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
  // rechts stehen die Zahlen der Energie: W_F davor
  const fx = sc.axes ? W - 40 : W - 6
  const fi = Math.round(((fx - 10) / W) * (N - 1))
  // Text in der Textfarbe (4,5 : 1): das Violett der Linie ist als Schrift zu schwach
  drawSymbol(ctx, pal.mutedFg, same ? 'W_F' : 'W_Fn', fx, y(frame.WFn[fi]) - 6, 'right')
  if (!same) drawSymbol(ctx, pal.mutedFg, 'W_Fp', fx, y(frame.WFp[fi]) + 16, 'right')
  // neben einem Einschub links (Halbleiter: Besetzung) beginnt der Titel rechts davon
  if (sc.axes?.y) axisText(ctx, pal, sc.axes.y, sc.labelX ?? 6, 14)
  if (sc.axes) axisText(ctx, pal, sc.axes.x, W - 6, H - 5, 'right')
}

export type FieldScene = LensBase & {
  labels: { rho: string; E: string; phi: string }
  /** Faktor je Zeile von der Einheit im Bild zur Einheit im Titel (E: V/cm → kV/cm) */
  rowScale?: [number, number, number]
}

type Curve = { u: Float64Array; v: Float64Array }

/** E als Streckenzug über die Kästen der Raumladung: die Spitze am Übergang ist genau |E|max */
function fieldCurve(f: Frame): Curve {
  if (!f.blocks) return { u: f.u, v: f.E }
  const u = [0]
  const v = [0]
  const put = (uu: number, vv: number) => {
    u.push(uu)
    v.push(vv)
  }
  for (const b of f.blocks) {
    // zwischen zwei Kästen (neutrales Gebiet) ist kein Feld
    if (b.u0 > u[u.length - 1] + 1e-9) {
      put(u[u.length - 1], 0)
      put(b.u0, 0)
    }
    put(b.u0, b.E0)
    put(b.u1, b.E1)
  }
  put(u[u.length - 1], 0)
  put(1, 0)
  return { u: Float64Array.from(u), v: Float64Array.from(v) }
}

/**
 * Kasten in px: mindestens 1,5 breit. Die hoch dotierte Seite ist oft tausendmal schmaler als die
 * andere; sie bleibt am Übergang stehen und wächst nach außen.
 */
function boxX(blocks: readonly FrameBlock[], i: number, W: number): [number, number] {
  const b = blocks[i]
  const x0 = b.u0 * W
  const x1 = b.u1 * W
  if (x1 - x0 >= 1.5) return [x0, x1]
  const next = blocks[i + 1]
  const junctionRight = !!next && next.rho * b.rho < 0 && next.u0 - b.u1 < 1e-9
  return junctionRight ? [x1 - 1.5, x1] : [x0, x0 + 1.5]
}

/** Feld und Ladung: ϱ als Kästen, E als Dreieck mit heller Fläche, φ als Linie */
export function drawField(ctx: CanvasRenderingContext2D, pal: Palette, sc: FieldScene) {
  const { W, H, frame } = sc
  ctx.clearRect(0, 0, W, H)
  frameEdges(ctx, pal, sc)
  const band = (H - TOP - BOTTOM) / 3
  const rows = [TOP, TOP + band, TOP + 2 * band]
  const draw = (pick: (f: Frame) => Curve, row: number, color: string, fill: string | null, sym: string) => {
    const cur = pick(frame)
    const X = cur.u.map((u) => u * W)
    // ohne Rand: das Ende der Skala steht als Größtwert daneben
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
    // der Titel wie bei ϱ unter den Kurven: auf dem Telefon deckte er das Feld des Emitters zu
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
  // Titel der Zeile oben links, Größtwert oben und unten rechts; in einer niedrigen Zeile nur, was
  // nicht in der Zahl darüber steht (die Nulllinie bleibt)
  const rowTitle = (row: number, k: number, sym: string) => {
    if (sc.axes?.rows?.[k]) axisText(ctx, pal, sc.axes.rows[k], 6, row + 12)
    else drawSymbol(ctx, pal.mutedFg, sym, 6, row + 14)
  }
  const rowNumbers = (row: number, k: number, mag: number) => {
    if (!sc.axes?.rows?.[k]) return
    const y0 = row + band / 2
    const f = sc.rowScale?.[k] ?? 1
    tickText(ctx, pal, `+${sc.axes.fmt(mag * f)}`, W - 4, y0 - (band / 2 - 4) + 10)
    if (band - 20 >= 12) tickText(ctx, pal, `−${sc.axes.fmt(mag * f)}`, W - 4, y0 + (band / 2 - 4) - 2)
    if (band / 2 - 17 >= 12) tickText(ctx, pal, '0', W - 4, y0 - 3)
  }
  // ϱ: positive Ladung orange, negative blau; die Schatten als Umriss über den deckenden Flächen,
  // sonst verschwände ein schmalerer oder niedrigerer Kasten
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
  // die Umrisse über dem Titel: beim Transistor steht die schmale Säule des Emitters auf dem Telefon
  // sonst unter ihm
  rowTitle(rows[0], 0, sc.labels.rho)
  rowNumbers(rows[0], 0, mag)
  for (const sh of sc.shadows) outline(sh.frame.blocks ?? [], () => sh.color)
  outline(blocks, (rho) => (rho > 0 ? pal.ho : pal.el))
  draw(fieldCurve, rows[1], pal.field, alpha(pal.field, 0.15), sc.labels.E)
  draw((f) => ({ u: f.u, v: f.phi }), rows[2], pal.fg, null, sc.labels.phi)
  axisTitles(ctx, pal, { ...sc, axes: sc.axes ? { ...sc.axes, y: undefined } : undefined })
}

export type DensityScene = LensBase & {
  ni: number
  /** Diffusionslängen als Maße: Anfang in u, Länge in u */
  lengths?: { u: number; len: number; label: string; dir: 1 | -1 }[]
  /** Maßstab der Lupe je Trägerart */
  scale?: { e: string; h: string }
  min?: number
}

/** Dichten n und p logarithmisch, n_i gestrichelt */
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
  hi = Math.ceil(Math.max(hi, lg(sc.ni)) + 0.5)
  lo = Math.floor(Math.max(Math.min(lo, lg(sc.ni)) - 0.5, sc.min ?? hi - 22))
  // n_i bleibt im Bild (GaN: 10⁻¹⁰ cm⁻³ lag unter der Untergrenze), höchstens 30 Dekaden
  if (sc.ni > 0 && lg(sc.ni) < lo + 0.5) lo = Math.max(Math.floor(lg(sc.ni) - 0.5), hi - 30)
  if (hi - lo < 4) lo = hi - 4
  const y = (v: number) => TOP + (1 - (lg(v) - lo) / (hi - lo)) * (H - TOP - BOTTOM)
  frameEdges(ctx, pal, sc)
  // Dekaden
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
    // noch tiefer (AlN, SiO₂): am unteren Rand mit Pfeil nach unten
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
  // Kurven unter der Skala (Minoritäten unter Sperr bei 10⁻⁸⁰, Schatten) bleiben im Diagramm
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, TOP, W, H - TOP - BOTTOM)
  ctx.clip()
  for (const sh of sc.shadows) {
    ctx.strokeStyle = sh.color
    ctx.lineWidth = 1.5
    const SX = xs(sh.frame, W)
    polyline(ctx, SX, sh.frame.n.map(y))
    ctx.stroke()
    polyline(ctx, SX, sh.frame.p.map(y))
    ctx.stroke()
  }
  ctx.lineWidth = 2
  ctx.strokeStyle = pal.el
  polyline(ctx, X, frame.n.map(y))
  ctx.stroke()
  ctx.strokeStyle = pal.ho
  polyline(ctx, X, frame.p.map(y))
  ctx.stroke()
  ctx.restore()
  const N = frame.u.length
  const inside = (yy: number) => Math.min(H - BOTTOM, Math.max(TOP + 12, yy))
  // Zeichen in der Textfarbe (4,5 : 1), sie stehen direkt an ihrer farbigen Kurve
  drawSymbol(ctx, pal.fg, 'n', 6, inside(y(frame.n[3]) - 6))
  drawSymbol(ctx, pal.fg, 'p', 6, inside(y(frame.p[3]) + 16))
  void N
  // Diffusionslängen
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
  /** Anteile ①–④ relativ zum Emitterstrom (gezeichnet) und Lage der Basis */
  parts: { one: number; two: number; three: number; four: number }
  base: [number, number]
  labels: [string, string, string, string]
  /** pnp: ① sind Löcher, ② Elektronen */
  pnp?: boolean
  /** Invers: der Kollektor injiziert, das Bild läuft von rechts nach links (gespiegelt) */
  reversed?: boolean
}

/** Bipolar: Aufteilung der Ströme ①–④ als Flussbild über dem Bauelement */
export function drawCurrents(ctx: CanvasRenderingContext2D, pal: Palette, sc: CurrentsScene) {
  const { W, H } = sc
  ctx.clearRect(0, 0, W, H)
  frameEdges(ctx, pal, sc)
  const yMid = H * 0.42
  const scale = (H * 0.5) / Math.max(1e-9, sc.parts.one + sc.parts.two + sc.parts.three, sc.parts.four)
  // ② und ④ laufen unten (ab 0,8·H) aus dem Bild: nie breiter als der Platz dort
  const t1 = Math.max(3, sc.parts.one * scale)
  const t2 = Math.min(H * 0.18, Math.max(3, sc.parts.two * scale))
  const t3 = Math.max(3, sc.parts.three * scale)
  const t4 = Math.min(H * 0.18, Math.max(3, sc.parts.four * scale))
  // invers gespiegelt: die Basis liegt dann an der gespiegelten Stelle, die Bänder laufen nach links
  const rev = !!sc.reversed
  const [b0, b1] = (rev ? [1 - sc.base[1], 1 - sc.base[0]] : sc.base).map((u) => u * W)
  const bm = (b0 + b1) / 2
  ctx.save()
  if (rev) {
    ctx.translate(W, 0)
    ctx.scale(-1, 1)
  }
  // ① Minoritäten der Basis vom Emitter bis zum Kollektor (npn Elektronen, pnp Löcher), hinter der
  // Basis schmaler um ③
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
  // ③ rekombinieren in der Basis: nach unten zum Basiskontakt
  ctx.fillStyle = alpha(pal.fermi, 0.4)
  ctx.beginPath()
  ctx.moveTo(b0, yMid + t1 / 2)
  ctx.bezierCurveTo(bm, yMid + t1 / 2, bm - t3 / 2, H * 0.75, bm - t3 / 2, H)
  ctx.lineTo(bm + t3 / 2, H)
  ctx.bezierCurveTo(bm + t3 / 2, H * 0.75, bm + t3, yMid + t1 / 2 + t3, b0, yMid + (t1 + t3) / 2)
  ctx.closePath()
  ctx.fill()
  // ② Majoritäten der Basis in den Emitter (npn Löcher, pnp Elektronen)
  ctx.fillStyle = alpha(minor, 0.4)
  ctx.beginPath()
  ctx.moveTo(bm - t3 / 2 - 4 - t2, H)
  ctx.bezierCurveTo(bm - t3 / 2 - 4 - t2, H * 0.82, b0 * 0.6, H * 0.8, 0, H * 0.8)
  ctx.lineTo(0, H * 0.8 + t2)
  ctx.bezierCurveTo(b0 * 0.6, H * 0.8 + t2, bm - t3 / 2 - 4, H * 0.86, bm - t3 / 2 - 4, H)
  ctx.closePath()
  ctx.fill()
  // ④ Sperrstrom des BC-Übergangs
  ctx.fillStyle = alpha(pal.field, 0.4)
  ctx.beginPath()
  ctx.moveTo(b1 + 6, H)
  ctx.bezierCurveTo(b1 + 6, H * 0.85, b1 + 30, H * 0.8, W, H * 0.8)
  ctx.lineTo(W, H * 0.8 + t4)
  ctx.bezierCurveTo(b1 + 30, H * 0.8 + t4, b1 + 6 + t4, H * 0.86, b1 + 6 + t4, H)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  // Beschriftung nicht gespiegelt, aber an der gespiegelten Stelle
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
  /** Tiefe y in cm, Energien in eV */
  y: Float64Array
  WL: Float64Array
  WV: Float64Array
  WFn: number
  WFgate: number
  Uox: number
  n: Float64Array
  p: Float64Array
  rho: Float64Array
  /** Schatten: ihre Bänder, jeder über seiner Tiefe (gezeichnet über einer gemeinsamen) */
  shadows: readonly { y: Float64Array; WL: Float64Array; WV: Float64Array; color: string }[]
  labels: { gate: string; oxide: string; substrate: string }
  axes?: LensAxes
}

/** MOSFET quer unter dem Gate: von links Gate, Oxid, Substrat; darunter klein log n, log p */
export function drawCross(ctx: CanvasRenderingContext2D, pal: Palette, sc: CrossScene) {
  const { W, H } = sc
  ctx.clearRect(0, 0, W, H)
  const gateW = W * 0.1
  const oxW = W * 0.08
  const x0 = gateW + oxW
  // Eine Tiefe für alle: jeder Querschnitt reicht 3·w_d weit, über der eigenen Tiefe sähe jede RLZ
  // gleich breit aus. Ein flacherer läuft mit seinem letzten Wert (neutrales Gebiet) bis zum Rand.
  const depth = Math.max(sc.y[sc.y.length - 1], ...sc.shadows.map((sh) => sh.y[sh.y.length - 1]))
  const across = (ys: Float64Array, arr: Float64Array, map: (v: number) => number) => {
    const last = map(arr[arr.length - 1])
    polyline(ctx, [...ys.map((yy) => x0 + (yy / depth) * (W - x0)), W], [...arr.map(map), last])
    ctx.stroke()
  }
  const top = H * 0.62
  // Energie im Oxid an der Grenze zum Gate: um U_ox unter W_L an der Oberfläche (ein positives Gate
  // zieht die Elektronen an, die Energie fällt zum Gate hin)
  const WLgate = sc.WL[0] - sc.Uox
  const [lo, hi] = range([sc.WL, sc.WV, [sc.WFn, sc.WFgate, 0, WLgate], ...sc.shadows.flatMap((sh) => [sh.WL, sh.WV])], 0.12)
  const ey = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (top - TOP - 8)
  // Gate (Metall), Oxid
  ctx.fillStyle = alpha(pal.ring, 0.35)
  ctx.fillRect(0, 0, gateW, top)
  ctx.fillStyle = pal.card
  ctx.fillRect(gateW, 0, oxW, top)
  ctx.strokeStyle = pal.border
  ctx.strokeRect(gateW + 0.5, 0.5, oxW - 1, top - 1)
  // Fermi des Gates
  ctx.save()
  ctx.strokeStyle = pal.fermi
  ctx.lineWidth = 2
  ctx.setLineDash([6, 4])
  ctx.beginPath()
  ctx.moveTo(4, ey(sc.WFgate))
  ctx.lineTo(gateW - 4, ey(sc.WFgate))
  ctx.stroke()
  // W_Fp im Substrat (0) und W_Fn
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
  // Feld im Oxid: Abfall der Energie über das Oxid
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
    // Zahlen der Energie rechts im Substrat, 0 bei W_F im Substrat; Titel über dem Substrat
    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, 0, W - x0, top)
    ctx.clip()
    rightTicks(ctx, pal, W, lo, hi, ey, sc.axes.fmt, 0)
    ctx.restore()
    // bis vor W_L rechts
    if (sc.axes.y) axisText(ctx, pal, sc.axes.y, x0 + 6, 14, 'left', W - 64)
  }
  // klein: log n, log p über der Tiefe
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
    // Dekaden der Dichten rechts, Titel oben links, Tiefe unten rechts
    ctx.font = MONO
    ctx.textAlign = 'right'
    ctx.fillStyle = pal.hour
    const stepDec = dh - dl > 12 ? 6 : dh - dl > 6 ? 3 : 1
    for (let d = Math.ceil(dl / stepDec) * stepDec; d <= dh; d += stepDec) {
      const yy = by + 3 + (1 - (d - dl) / (dh - dl)) * (bh - 6)
      // nicht unter dem Titel oben und nicht neben „Tiefe y →“ unten
      if (yy < by + 24 || yy > by + bh - 18) continue
      ctx.fillText(`10${sup(d)}`, W - 4, yy + 4)
    }
    if (sc.axes.y2) axisText(ctx, pal, sc.axes.y2, x0 + 6, by + 14)
    axisText(ctx, pal, sc.axes.x, W - 6, H - 10, 'right')
  }
  ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
  ctx.fillStyle = pal.mutedFg
  ctx.textAlign = 'center'
  // Gate und Oxid nur, wenn ihr Name in ihren Streifen passt (schmal lagen sie als „GateOxid“ ineinander)
  if (ctx.measureText(sc.labels.gate).width <= gateW - 4) ctx.fillText(sc.labels.gate, gateW / 2, H - 8)
  if (ctx.measureText(sc.labels.oxide).width <= oxW - 4) ctx.fillText(sc.labels.oxide, gateW + oxW / 2, H - 8)
  ctx.textAlign = 'left'
  // in einer niedrigen Linse läge der Name auf den Bändern
  if (top - 8 - TOP >= 60) ctx.fillText(sc.labels.substrate, x0 + 6, top - 6)
}

export type AlongScene = LensBase & {
  /** über den Kanal (u von WELL bis 1 − WELL): U(x), Q_K(x), W_L an der Oberfläche */
  U: Float64Array
  Q: Float64Array
  WLs: Float64Array
  /** Träger des Kanals: Farbe von Q_K */
  carrier: 'e' | 'h'
  /** kleinste Skala von Q_K in A·s/cm²: ohne Kanal liegt die Ladung auf der Nulllinie */
  Qmin: number
  ch0: number
  ch1: number
  /** Schatten: Spannung, Ladung und W_L im Kanal */
  shadowLines: readonly { U: ArrayLike<number>; Q: ArrayLike<number>; WLs: ArrayLike<number>; color: string }[]
  /** Faktor je Zeile zur Einheit im Titel */
  rowScale?: [number, number, number]
  labels: { U: string; Q: string; W: string }
}

/** MOSFET längs des Kanals: Spannung im Kanal, Kanalladung, W_L an der Oberfläche */
export function drawAlong(ctx: CanvasRenderingContext2D, pal: Palette, sc: AlongScene) {
  const { W, H } = sc
  ctx.clearRect(0, 0, W, H)
  frameEdges(ctx, pal, sc)
  const n = sc.U.length
  const X = Array.from({ length: n }, (_, i) => (sc.ch0 + ((sc.ch1 - sc.ch0) * i) / (n - 1)) * W)
  const band = (H - TOP - BOTTOM) / 3
  const row = (k: number) => TOP + k * band
  // Skala je Zeile: die Ladung von 0 an, Spannung und Energie um ihre Mitte, mindestens 50 mV (in V
  // und eV), sonst füllte bei flachem Kanal der Rechenfehler des Oberflächenpotentials die Zeile
  const plot = (arr: ArrayLike<number>, k: number, color: string, sym: string, pick: (l: AlongScene['shadowLines'][number]) => ArrayLike<number>, charge = false) => {
    const [min, max] = extent([arr, ...sc.shadowLines.map(pick)])
    if (!Number.isFinite(min)) return
    const mid = (min + max) / 2
    const half = 0.65 * Math.max(max - min, 0.05)
    const [lo, hi] = charge ? [0, 1.15 * Math.max(max, sc.Qmin)] : [mid - half, mid + half]
    const y = (v: number) => row(k) + 4 + (1 - (v - lo) / (hi - lo)) * (band - 8)
    // der Titel unter den Kurven: auf dem Telefon deckte er die halbe Zeile zu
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
      // Kleinster und größter Wert rechts auf ihrer Höhe; der kleinste nur, wo er nicht im größten
      // steht und anders lautet
      const f = sc.rowScale?.[k] ?? 1
      const at = (v: number) => Math.min(row(k + 1) - 6, Math.max(row(k) + 13, y(v) + 4))
      // Rundungsrest (U = 0 am vertauschten Source: 10⁻¹⁶ V) ist 0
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

/** Halbleiter: Besetzung f(W) mal Zustandsdichte, klein links in der Linse */
export function drawOccupancy(
  ctx: CanvasRenderingContext2D,
  pal: Palette,
  x0: number,
  y0: number,
  w: number,
  h: number,
  p: { Wg: number; eta: number; kT: number; lnN: number; lnP: number },
  /** Titel der waagrechten Achse (Besetzung f, von 0 bis 1) */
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
  // f(W)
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
  // Träger als Flächen: D(W)·f über W_L, D(W)·(1 − f) unter W_V (normiert, Wurzel)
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
    // passt der Titel nicht in den Einschub, nur das Formelzeichen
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
