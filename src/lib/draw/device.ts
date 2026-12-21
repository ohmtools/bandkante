// Das Bauelement auf Canvas: Gebiete, Ionen, Licht, Leuchten, Teilchen, Lesekopf. Neutrale Gebiete
// haben die Fläche ihrer Majorität (p orange, n blau) und zeigen die Ionen blass (30 %); in der RLZ
// fehlt die Fläche, die Ionen stehen voll da.
import { alpha, drawDot, drawDots, drawFlashes, drawIon, drawReadhead, drawSymbol, roundRect, symbolWidth, type Palette } from '@/lib/draw/common'
import type { DrawnZone, Frame } from '@/lib/frame'
import { home, type Dot, type Flash } from '@/lib/particles'
import { SURFACE } from '@/lib/plans'
import { WELL } from '@/lib/view'

export type DeviceScene = {
  W: number
  H: number
  frame: Frame
  dots: Dot[]
  flashes: Flash[]
  /** Ionen je Gebiet: welche Art an welcher Stelle (u des Übergangs für die RLZ) */
  ions: (zone: DrawnZone, u: number) => 'A' | 'D' | 'N' | null
  /** Licht: Mitte und halbe Breite in u, Stärke 0…1 */
  /** Lichtkegel: Lampe bei u, unten über [u − half, u + half] oder genau über [u0, u1] (dort entstehen die Paare) */
  light?: { u: number; half: number; strength: number; u0?: number; u1?: number }
  /** Leuchten am Übergang: Farbe und Helligkeit; Wärme statt Licht */
  glow?: { u: number; color: string; strength: number; heat: boolean }
  readhead?: number | null
  /** Überblenden beim Wechsel des Bauelements (0…1) */
  fade?: number
  /** Maßpfeil L_n beim Transistor: Anfang und Länge in u, unterbrochen, mit Formelzeichen */
  arrow?: { u: number; len: number; broken: boolean; label: string }
}

const PAD = 0.5

function zoneFill(pal: Palette, kind: DrawnZone['kind']): string | null {
  switch (kind) {
    case 'p':
      return pal.hoFill
    case 'n':
      return pal.elFill
    case 'metal':
      return alpha(pal.ring, 0.45)
    case 'i':
      return pal.muted
    case 'oxide':
      return pal.card
    default:
      return null
  }
}

/** Stab (Halbleiter, pn, Transistor) */
export function drawBar(ctx: CanvasRenderingContext2D, pal: Palette, sc: DeviceScene) {
  const { W, H, frame } = sc
  ctx.clearRect(0, 0, W, H)
  ctx.save()
  roundRect(ctx, PAD, PAD, W - 2 * PAD, H - 2 * PAD, 10)
  ctx.clip()
  for (const z of frame.zones) {
    const f = zoneFill(pal, z.kind)
    if (!f) continue
    ctx.fillStyle = f
    ctx.fillRect(z.u0 * W, 0, (z.u1 - z.u0) * W + 0.5, H)
  }
  // Ionen auf dem Raster 18 px
  const step = 18
  for (const z of frame.zones) {
    const x0 = z.u0 * W
    const x1 = z.u1 * W
    for (let x = Math.ceil(x0 / step) * step + step / 2 - step; x < x1; x += step) {
      if (x < x0 + 3) continue
      for (let y = step / 2 + 2; y < H - 6; y += step) {
        const kind = sc.ions(z, x / W)
        if (!kind) continue
        const a = z.kind === 'rlz' ? 1 : 0.3
        drawIon(ctx, pal, kind, x, y, a)
      }
    }
  }
  if (sc.light && sc.light.strength > 0) {
    const cx = sc.light.u * W
    // neben der gedehnten RLZ liegt der Kegel unsymmetrisch um die Lampe
    const a = (sc.light.u0 ?? sc.light.u - sc.light.half) * W
    const b = (sc.light.u1 ?? sc.light.u + sc.light.half) * W
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, alpha(pal.warn, 0.08 + 0.22 * sc.light.strength))
    g.addColorStop(1, alpha(pal.warn, 0.04 + 0.1 * sc.light.strength))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(cx - (cx - a) * 0.6, 0)
    ctx.lineTo(cx + (b - cx) * 0.6, 0)
    ctx.lineTo(b, H)
    ctx.lineTo(a, H)
    ctx.closePath()
    ctx.fill()
  }
  if (sc.glow && sc.glow.strength > 0) {
    const cx = sc.glow.u * W
    const g = ctx.createRadialGradient(cx, H / 2, 2, cx, H / 2, H * (sc.glow.heat ? 0.35 : 0.7))
    const a = Math.min(sc.glow.heat ? 0.25 : 0.7, sc.glow.strength * (sc.glow.heat ? 0.4 : 1))
    g.addColorStop(0, alpha(sc.glow.color, a))
    g.addColorStop(1, alpha(sc.glow.color, 0))
    ctx.fillStyle = g
    ctx.fillRect(cx - H, 0, 2 * H, H)
    if (sc.glow.heat) {
      ctx.strokeStyle = alpha(pal.warn, a)
      ctx.lineWidth = 1.5
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath()
        for (let y = H * 0.85; y > H * 0.15; y -= 4) {
          const x = cx + k * 14 + Math.sin(y / 9) * 3
          if (y === H * 0.85) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    }
  }
  ctx.globalAlpha = sc.fade ?? 1
  drawFlashes(ctx, pal, sc.flashes, (u, v) => [u * W, v * H])
  drawDots(ctx, pal, sc.dots, (u, v) => [u * W, v * H])
  ctx.globalAlpha = 1
  if (sc.arrow) drawArrow(ctx, pal, sc.arrow, W, H)
  ctx.restore()
  ctx.strokeStyle = pal.ring
  ctx.lineWidth = 1
  roundRect(ctx, PAD, PAD, W - 2 * PAD, H - 2 * PAD, 10)
  ctx.stroke()
  if (sc.readhead !== null && sc.readhead !== undefined) drawReadhead(ctx, pal, sc.readhead * W, 0, H)
}

function drawArrow(ctx: CanvasRenderingContext2D, pal: Palette, a: NonNullable<DeviceScene['arrow']>, W: number, H: number) {
  const y = H - 10
  const x0 = a.u * W
  const len = Math.min(a.len * W, W - x0 - 8)
  const x1 = x0 + len
  ctx.strokeStyle = pal.mutedFg
  ctx.fillStyle = pal.mutedFg
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x0, y - 4)
  ctx.lineTo(x0, y + 4)
  if (a.broken) {
    const m = x0 + len * 0.6
    ctx.moveTo(x0, y)
    ctx.lineTo(m - 3, y)
    ctx.moveTo(m - 5, y + 4)
    ctx.lineTo(m - 1, y - 4)
    ctx.moveTo(m + 1, y + 4)
    ctx.lineTo(m + 5, y - 4)
    ctx.moveTo(m + 3, y)
    ctx.lineTo(x1, y)
  } else {
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
  }
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x1, y)
  ctx.lineTo(x1 - 5, y - 3)
  ctx.lineTo(x1 - 5, y + 3)
  ctx.closePath()
  ctx.fill()
  // Beschriftung klein und blass: hinter der Spitze, sonst über dem Anfang des Pfeils
  const size = 11
  const w = symbolWidth(ctx, a.label, size)
  const halo = alpha(pal.bg, 0.85)
  if (x1 + 4 + w <= W - 8) drawSymbol(ctx, pal.mutedFg, a.label, x1 + 4, y + 3, 'left', { size, halo })
  else drawSymbol(ctx, pal.mutedFg, a.label, x0 + 4, y - 5, 'left', { size, halo })
}

export type MosScene = {
  W: number
  H: number
  dots: Dot[]
  flashes: Flash[]
  nfet: boolean
  /** gezeichnete Dicke des Oxids in px */
  oxide: number
  /** Kanal: Dicke je Stelle u (0…1 über den Kanal) in px */
  channel: (t: number) => number
  /** Tiefe der Verarmung unter dem Gate an Source und Drain, Anteil der Höhe unter der Oberfläche */
  depS: number
  depD: number
  /** Ort des Abschnürpunkts (0…1 über den Kanal) oder null */
  pinch: number | null
  cut: number
  fade?: number
  /** Namen der Kontakte und des Substrats (Texte kommen aus der Oberfläche) */
  labels?: { source: string; gate: string; drain: string; substrate: string }
}

/** MOSFET im Querschnitt; die Oberfläche liegt bei einem Drittel der Höhe */
export function drawMos(ctx: CanvasRenderingContext2D, pal: Palette, sc: MosScene) {
  const { W, H } = sc
  ctx.clearRect(0, 0, W, H)
  ctx.save()
  roundRect(ctx, PAD, PAD, W - 2 * PAD, H - 2 * PAD, 10)
  ctx.clip()
  const ys = SURFACE * H
  const sub = sc.nfet ? pal.hoFill : pal.elFill
  const well = sc.nfet ? pal.elFill : pal.hoFill
  // Substrat
  ctx.fillStyle = sub
  ctx.fillRect(0, ys, W, H - ys)
  // Verarmung: um die Wannen und unter dem Gate, am Drain tiefer
  const gx0 = WELL * W
  const gx1 = (1 - WELL) * W
  const dep = H - ys
  ctx.fillStyle = pal.bg
  ctx.beginPath()
  ctx.moveTo(0, ys)
  ctx.lineTo(0, ys + dep * 0.5 + 10)
  ctx.quadraticCurveTo(gx0 + 10, ys + dep * 0.55 + 10, gx0 + 20, ys + sc.depS * dep)
  ctx.lineTo(gx1 - 20, ys + sc.depD * dep)
  ctx.quadraticCurveTo(gx1 - 10, ys + dep * 0.62 + 14, W, ys + dep * 0.6 + 14)
  ctx.lineTo(W, ys)
  ctx.closePath()
  ctx.fill()
  // Ionen in Substrat und Verarmung
  const step = 18
  for (let x = step / 2; x < W; x += step) {
    for (let y = ys + step / 2; y < H - 4; y += step) {
      const inWell = (x < gx0 && y < ys + dep * 0.5) || (x > gx1 && y < ys + dep * 0.6)
      const t = Math.min(1, Math.max(0, (x - gx0) / (gx1 - gx0)))
      const depth = ys + (sc.depS + (sc.depD - sc.depS) * t) * dep
      const depleted = inWell ? false : x > gx0 && x < gx1 ? y < depth : false
      const kind = inWell ? (sc.nfet ? 'D' : 'A') : sc.nfet ? 'A' : 'D'
      drawIon(ctx, pal, kind, x, y, depleted ? 1 : 0.3)
    }
  }
  // Wannen
  ctx.fillStyle = well
  ctx.beginPath()
  ctx.moveTo(0, ys)
  ctx.lineTo(gx0 + 8, ys)
  ctx.quadraticCurveTo(gx0 + 6, ys + dep * 0.48, 0, ys + dep * 0.5)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(W, ys)
  ctx.lineTo(gx1 - 8, ys)
  ctx.quadraticCurveTo(gx1 - 6, ys + dep * 0.58, W, ys + dep * 0.6)
  ctx.closePath()
  ctx.fill()
  // Kanal: blauer Keil an der Oberfläche
  ctx.fillStyle = alpha(sc.nfet ? pal.el : pal.ho, 0.55)
  ctx.beginPath()
  ctx.moveTo(gx0 - 2, ys)
  const n = 40
  for (let i = 0; i <= n; i++) {
    const t = i / n
    ctx.lineTo(gx0 + (gx1 - gx0) * t, ys + sc.channel(t))
  }
  ctx.lineTo(gx1 + 2, ys)
  ctx.closePath()
  ctx.fill()
  // Oxid und Gate, Kontakte
  ctx.fillStyle = pal.card
  ctx.fillRect(gx0 - 4, ys - sc.oxide, gx1 - gx0 + 8, sc.oxide)
  ctx.strokeStyle = pal.ring
  ctx.lineWidth = 1
  ctx.strokeRect(gx0 - 4 + 0.5, ys - sc.oxide + 0.5, gx1 - gx0 + 7, sc.oxide - 1)
  ctx.fillStyle = alpha(pal.ring, 0.55)
  const gateH = Math.min(26, ys - sc.oxide - 10)
  ctx.fillRect(gx0, ys - sc.oxide - gateH, gx1 - gx0, gateH)
  ctx.fillRect(WELL * 0.15 * W, ys - 18, WELL * 0.6 * W, 18)
  ctx.fillRect(W - WELL * 0.75 * W, ys - 18, WELL * 0.6 * W, 18)
  ctx.globalAlpha = sc.fade ?? 1
  drawFlashes(ctx, pal, sc.flashes, (u, v) => [u * W, v * H])
  drawDots(ctx, pal, sc.dots, (u, v) => [u * W, v * H])
  ctx.globalAlpha = 1
  // Namen nach den Teilchen, die in Wannen und Substrat mit einem Rand in der Farbe ihres Gebiets
  if (sc.labels) {
    const lb = sc.labels
    ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillStyle = pal.fg
    const fits = (t: string, w: number) => ctx.measureText(t).width < w - 6
    const sw = WELL * 0.6 * W
    if (fits(lb.source, sw)) ctx.fillText(lb.source, WELL * 0.45 * W, ys - 9)
    if (fits(lb.drain, sw)) ctx.fillText(lb.drain, W - WELL * 0.45 * W, ys - 9)
    // „Gate“ links im Gate: die Mitte trägt die Plakette E_ox (etwa 130 px breit, oben mittig)
    ctx.textAlign = 'left'
    if (gateH >= 14 && gx0 + 8 + ctx.measureText(lb.gate).width + 8 <= W / 2 - 66) ctx.fillText(lb.gate, gx0 + 8, ys - sc.oxide - gateH / 2)
    ctx.textAlign = 'center'
    // Wannen n⁺ (p⁺ beim pFET) und das Substrat unten rechts
    ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
    ctx.textAlign = 'left'
    const named = (t: string, x: number, y: number, halo: string) => {
      ctx.strokeStyle = halo
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeText(t, x, y)
      ctx.fillText(t, x, y)
    }
    const wellText = sc.nfet ? 'n⁺' : 'p⁺'
    named(wellText, WELL * 0.5 * W, ys + dep * 0.25, well)
    ctx.textAlign = 'right'
    named(wellText, W - WELL * 0.5 * W, ys + dep * 0.3, well)
    ctx.textBaseline = 'alphabetic'
    named(lb.substrate, W - PAD - 10, H - PAD - 8, sub)
    ctx.textAlign = 'left'
  }
  if (sc.pinch !== null) {
    const px = gx0 + (gx1 - gx0) * sc.pinch
    ctx.fillStyle = pal.fg
    ctx.beginPath()
    ctx.arc(px, ys + 2, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  ctx.strokeStyle = pal.ring
  roundRect(ctx, PAD, PAD, W - 2 * PAD, H - 2 * PAD, 10)
  ctx.stroke()
  // Schnitt
  const cx = gx0 + (gx1 - gx0) * sc.cut
  drawReadhead(ctx, pal, cx, ys - sc.oxide - 30, H)
}

/**
 * Gedankenexperiment (S. 99–103): p- und n-Gebiet schieben sich zusammen, Löcher und Elektronen
 * diffundieren über die Grenze und rekombinieren, zurück bleiben die Ionen: die RLZ entsteht.
 * t von 0 bis 1. `zone` ist die RLZ des Bildes danach: sie wächst so weit in jedes Gebiet, wie sie dort
 * wirklich reicht (bei N_A ≫ N_D fast nur ins n-Gebiet).
 */
export function drawThought(ctx: CanvasRenderingContext2D, pal: Palette, W: number, H: number, t: number, junction: number, zone: { u0: number; u1: number }) {
  ctx.clearRect(0, 0, W, H)
  const push = Math.min(1, t / 0.45)
  const form = Math.min(1, Math.max(0, (t - 0.45) / 0.45))
  const gap = (1 - easeOut(push)) * W * 0.16
  const jx = junction * W
  const left = jx - gap / 2
  const right = jx + gap / 2
  const z0 = jx - (junction - zone.u0) * W * form
  const z1 = jx + (zone.u1 - junction) * W * form
  const block = (x0: number, x1: number, fill: string) => {
    ctx.fillStyle = fill
    roundRect(ctx, x0, 0.5, x1 - x0, H - 1, 10)
    ctx.fill()
    ctx.strokeStyle = pal.ring
    ctx.stroke()
  }
  block(0.5, left, pal.hoFill)
  block(right, W - 0.5, pal.elFill)
  if (form > 0) {
    ctx.fillStyle = pal.bg
    ctx.fillRect(z0, 1, z1 - z0, H - 2)
  }
  const step = 18
  for (let x = step / 2; x < W; x += step) {
    const inP = x < left
    const inN = x > right
    if (!inP && !inN) continue
    for (let y = step / 2 + 2; y < H - 6; y += step) {
      const inRlz = form > 0 && x > z0 && x < z1
      drawIon(ctx, pal, inP ? 'A' : 'D', x, y, inRlz ? 1 : 0.3)
    }
  }
  // Träger: nahe der Grenze laufen sie hinüber und verschwinden
  for (let k = 0; k < 26; k++) {
    const p = k % 2 === 0
    // dieselbe Verteilung wie im Bild danach: ein festes Vielfaches je Achse gab schräge Reihen
    const { a, b } = home(p ? 1 : 2, k >> 1)
    const y = b * H
    const x0 = p ? a * (left - 10) + 5 : right + 5 + a * (W - right - 10)
    const near = Math.abs(x0 - jx) < W * 0.12 || (x0 > zone.u0 * W && x0 < zone.u1 * W)
    const x = near && form > 0 ? x0 + (jx - x0) * Math.min(1, form * 1.4) : x0
    if (near && form > 0.75) continue
    drawDot(ctx, pal, p ? 'h' : 'e', x, y)
  }
}

function easeOut(x: number): number {
  return 1 - (1 - x) ** 3
}
