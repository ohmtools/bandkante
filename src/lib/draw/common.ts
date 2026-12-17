// Zeichnen auf Canvas: Farben aus den CSS-Variablen des Designs (DESIGN.md hier, „Das Bauelement“),
// Teilchen, Blitze, Lesekopf. Ohne React und ohne Texte; Formelzeichen kommen als Argument.
import type { Dot, Flash } from '@/lib/particles'

export type Palette = {
  bg: string
  fg: string
  muted: string
  mutedFg: string
  card: string
  border: string
  ring: string
  grid: string
  hour: string
  el: string
  elFill: string
  ho: string
  hoFill: string
  fermi: string
  fermiFill: string
  field: string
  fieldFill: string
  lime: string
  limeFill: string
  red: string
  warn: string
  dark: boolean
}

/** Liest die Farben aus den CSS-Variablen (shadcn speichert sie als Farbwerte) */
export function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string) => toCanvasColor(cs.getPropertyValue(`--${name}`).trim())
  return {
    bg: v('background'),
    fg: v('foreground'),
    muted: v('muted'),
    mutedFg: v('muted-foreground'),
    card: v('card'),
    border: v('border'),
    ring: v('ring'),
    grid: v('grid'),
    hour: v('hour'),
    el: v('kind-ue-border'),
    elFill: v('kind-ue'),
    ho: v('kind-pr-border'),
    hoFill: v('kind-pr'),
    fermi: v('kind-s-border'),
    fermiFill: v('kind-s'),
    field: v('kind-tu-border'),
    fieldFill: v('kind-tu'),
    lime: v('kind-wf-border'),
    limeFill: v('kind-wf'),
    red: v('accent-red'),
    warn: v('warning'),
    dark: document.documentElement.classList.contains('dark'),
  }
}

/** Canvas kennt nicht jedes CSS-Farbformat (oklch in älteren Browsern): über ein 1×1-Canvas */
export function toCanvasColor(css: string): string {
  if (!css) return '#888'
  if (/^#|^rgb/.test(css)) return css
  const c = document.createElement('canvas').getContext('2d')
  if (!c) return css
  c.fillStyle = '#000'
  c.fillStyle = css
  return c.fillStyle
}

export function alpha(color: string, a: number): string {
  if (color.startsWith('#')) {
    const hex = color.length === 4 ? color.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3') : color
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    return `rgba(${r},${g},${b},${a})`
  }
  const m = color.match(/rgba?\(([^)]+)\)/)
  if (m) {
    const [r, g, b] = m[1].split(',').map((x) => parseFloat(x))
    return `rgba(${r},${g},${b},${a})`
  }
  return color
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

export const MONO = '12px "Geist Mono Variable", ui-monospace, monospace'
export const SANS = '500 12px "Geist Variable", system-ui, sans-serif'

/** Elektron: gefüllter Punkt; Loch: Ring (beide 8 px) */
export function drawDot(ctx: CanvasRenderingContext2D, pal: Palette, kind: 'e' | 'h', x: number, y: number, size = 8, a = 1) {
  // mit der Deckkraft davor multipliziert: das Überblenden eines neuen Bauelements gilt auch hier
  const base = ctx.globalAlpha
  ctx.globalAlpha = base * a
  ctx.beginPath()
  if (kind === 'e') {
    ctx.fillStyle = pal.el
    ctx.arc(x, y, size / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.strokeStyle = pal.ho
    ctx.lineWidth = size >= 8 ? 2 : 1.5
    ctx.arc(x, y, size / 2 - 1, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.globalAlpha = base
}

export function drawDots(ctx: CanvasRenderingContext2D, pal: Palette, dots: Dot[], map: (u: number, v: number) => [number, number], size = 8) {
  for (const d of dots) {
    const [x, y] = map(d.u, d.v)
    drawDot(ctx, pal, d.kind, x, y, size, d.alpha)
  }
}

/** Paarerzeugung und Rekombination blitzen auf, beide Partner am selben Ort */
export function drawFlashes(ctx: CanvasRenderingContext2D, pal: Palette, flashes: Flash[], map: (u: number, v: number) => [number, number], color?: string) {
  for (const f of flashes) {
    const [x, y] = map(f.u, f.v)
    const a = 1 - f.age
    const r = 4 + 10 * f.age
    ctx.strokeStyle = alpha(color ?? (f.kind === 'gen' ? pal.warn : pal.fermi), a * 0.9)
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = alpha(color ?? (f.kind === 'gen' ? pal.warn : pal.fermi), a * 0.35)
    ctx.beginPath()
    ctx.arc(x, y, r * 0.6, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Ionen: Kreis mit Vorzeichen; Akzeptor blau mit Minus, Donator orange mit Plus; neutral grau */
export function drawIon(ctx: CanvasRenderingContext2D, pal: Palette, kind: 'A' | 'D' | 'N', x: number, y: number, a: number) {
  const color = kind === 'A' ? pal.el : kind === 'D' ? pal.ho : pal.ring
  ctx.globalAlpha = a
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(x, y, 5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  if (kind === 'N') {
    ctx.fillStyle = color
    ctx.arc(x, y, 1.8, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.moveTo(x - 2.5, y)
    ctx.lineTo(x + 2.5, y)
    if (kind === 'D') {
      ctx.moveTo(x, y - 2.5)
      ctx.lineTo(x, y + 2.5)
    }
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

/** Senkrechte rote Linie mit Punkt am oberen Ende */
export function drawReadhead(ctx: CanvasRenderingContext2D, pal: Palette, x: number, y0: number, y1: number, dot = true) {
  ctx.strokeStyle = pal.red
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, y0)
  ctx.lineTo(x, y1)
  ctx.stroke()
  if (dot) {
    ctx.fillStyle = pal.red
    ctx.beginPath()
    ctx.arc(x, y0 + 5, 5, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function dashedV(ctx: CanvasRenderingContext2D, color: string, x: number, y0: number, y1: number) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.moveTo(Math.round(x) + 0.5, y0)
  ctx.lineTo(Math.round(x) + 0.5, y1)
  ctx.stroke()
  ctx.restore()
}

/**
 * Ein Formelzeichen mit Index (W_L) auf Canvas; `size` ist die Größe des Zeichens in px, `halo` ein
 * Rand in der Farbe des Grunds (über Teilchen und Ionen lesbar)
 */
export function drawSymbol(
  ctx: CanvasRenderingContext2D,
  color: string,
  text: string,
  x: number,
  y: number,
  align: 'left' | 'right' = 'left',
  opts: { size?: number; halo?: string } = {},
) {
  const [base, sub] = text.split('_')
  const size = opts.size ?? 13
  const fBase = `italic ${size}px KaTeX_Math, "Times New Roman", serif`
  const fSub = `${Math.round(size * 0.77)}px "Geist Variable", system-ui, sans-serif`
  ctx.font = fBase
  const wb = ctx.measureText(base).width
  ctx.font = fSub
  const ws = sub ? ctx.measureText(sub).width : 0
  let x0 = align === 'right' ? x - wb - ws - (sub ? 1 : 0) : x
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = color
  const put = (t: string, font: string, tx: number, ty: number) => {
    ctx.font = font
    if (opts.halo) {
      ctx.save()
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = opts.halo
      ctx.strokeText(t, tx, ty)
      ctx.restore()
    }
    ctx.fillText(t, tx, ty)
  }
  put(base, fBase, x0, y)
  if (sub) {
    x0 += wb + 1
    put(sub, fSub, x0, y + Math.round(size * 0.3))
  }
}

/** Breite eines Formelzeichens mit Index, wie drawSymbol es zeichnet */
export function symbolWidth(ctx: CanvasRenderingContext2D, text: string, size = 13): number {
  const [base, sub] = text.split('_')
  ctx.font = `italic ${size}px KaTeX_Math, "Times New Roman", serif`
  const wb = ctx.measureText(base).width
  if (!sub) return wb
  ctx.font = `${Math.round(size * 0.77)}px "Geist Variable", system-ui, sans-serif`
  return wb + 1 + ctx.measureText(sub).width
}

export function polyline(ctx: CanvasRenderingContext2D, xs: ArrayLike<number>, ys: ArrayLike<number>, x0 = 0, x1 = xs.length) {
  ctx.beginPath()
  let started = false
  for (let i = x0; i < x1; i++) {
    const y = ys[i]
    if (!Number.isFinite(y)) {
      started = false
      continue
    }
    if (!started) {
      ctx.moveTo(xs[i], y)
      started = true
    } else ctx.lineTo(xs[i], y)
  }
}
