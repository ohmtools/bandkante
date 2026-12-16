// Wie jedes Bauelement im Bild liegt: Gebiete mit festen Plätzen, die RLZ gedehnt (ihre gezeichnete
// Breite wächst mit √(U_D − U), die echte steht in der Maßzeile), die Basis des Transistors mit
// sichtbarer Weite. Daraus das Bild (`Frame`) eines Zustands.
import { dilatedWidth, makeFrame, type DrawnZone, type Frame } from '@/lib/frame'
import type { BipolarState } from '@/lib/sims/bipolar'
import type { CrystalState } from '@/lib/sims/crystal'
import { depletionEdges, type JunctionState } from '@/lib/sims/junction'
import type { MosfetState } from '@/lib/sims/mosfet'

/** Lage des Übergangs im Bild (pn): 42 % der Breite */
export const JUNCTION_AT = 0.42

export function crystalZones(s: CrystalState): DrawnZone[] {
  const prm = s.params
  const kind = prm.material === 'SiO2' ? 'i' : prm.ND > prm.NA ? 'n' : prm.NA > prm.ND ? 'p' : 'i'
  return [{ kind, x0: 0, x1: prm.length, u0: 0, u1: 1 }]
}

export function junctionZones(s: JunctionState): DrawnZone[] {
  const prm = s.params
  const wd = dilatedWidth(s.barrier, 0.12, 0.73)
  const fp = prm.metal ? 0 : s.wp / s.w
  const a = JUNCTION_AT - wd * fp
  const b = JUNCTION_AT + wd * (1 - fp)
  const [edgeP, edgeN] = depletionEdges(prm, s.p, s.n)
  return [
    { kind: prm.metal ? 'metal' : 'p', x0: 0, x1: edgeP, u0: 0, u1: a },
    { kind: 'rlz', x0: edgeP, x1: edgeN, u0: a, u1: b },
    { kind: 'n', x0: edgeN, x1: prm.Wp + prm.Wn, u0: b, u1: 1 },
  ]
}

/** Gezeichnete Weite der Basis aus W_B (logarithmisch, 0,05 bis 20 µm) */
export function baseDrawnWidth(WB: number): number {
  const t = (Math.log10(WB) - Math.log10(0.05e-4)) / (Math.log10(20e-4) - Math.log10(0.05e-4))
  return 0.12 + 0.24 * Math.min(1, Math.max(0, t))
}

export const EMITTER_END = 0.24

export function bipolarZones(s: BipolarState): DrawnZone[] {
  const prm = s.params
  const npn = prm.type === 'npn'
  const outer = npn ? 'n' : 'p'
  const inner = npn ? 'p' : 'n'
  const j1 = EMITTER_END
  const j2 = j1 + baseDrawnWidth(prm.WB)
  const w1 = dilatedWidth(s.UD_BE - prm.UBE, 0.06, 0.93)
  const w2 = dilatedWidth(s.UD_BC - s.UBC, 0.06, 0.72)
  const f1 = s.bBE / s.wBE
  const f2 = s.bBC / s.wBC
  let a1 = j1 - w1 * (1 - f1)
  let b1 = j1 + w1 * f1
  let a2 = j2 - w2 * f2
  const b2 = j2 + w2 * (1 - f2)
  if (s.punch || b1 > a2) {
    const mid = Math.min(Math.max((b1 + a2) / 2, j1 + 0.005), j2 - 0.005)
    b1 = mid
    a2 = mid
  }
  a1 = Math.max(a1, 0.02)
  const xE = prm.WE
  const xC = prm.WE + prm.WB
  // Emitter und Kollektor behalten wie im Modell einen neutralen Rest (w_E, w_C): die RLZ reicht nie
  // über die Kontakte hinaus
  const eEdge = s.wE
  const cEdge = xC + prm.WC - s.wC
  return [
    { kind: outer, x0: 0, x1: eEdge, u0: 0, u1: a1 },
    { kind: 'rlz', x0: eEdge, x1: xE + s.bBE, u0: a1, u1: b1 },
    { kind: inner, x0: xE + s.bBE, x1: Math.max(xE + s.bBE, xC - s.bBC), u0: b1, u1: a2 },
    { kind: 'rlz', x0: Math.max(xE + s.bBE, xC - s.bBC), x1: cEdge, u0: a2, u1: b2 },
    { kind: outer, x0: cEdge, x1: xC + prm.WC, u0: b2, u1: 1 },
  ]
}

/** MOSFET: die Wannen nehmen links und rechts je 20 % ein, der Kanal liegt dazwischen */
export const WELL = 0.2

export function mosfetZones(s: MosfetState): DrawnZone[] {
  const L = s.params.L
  const outer = s.params.type === 'nfet' ? 'n' : 'p'
  const inner = s.params.type === 'nfet' ? 'p' : 'n'
  return [
    { kind: outer, x0: -0.25 * L, x1: 0, u0: 0, u1: WELL },
    { kind: inner, x0: 0, x1: L, u0: WELL, u1: 1 - WELL },
    { kind: outer, x0: L, x1: 1.25 * L, u0: 1 - WELL, u1: 1 },
  ]
}

export function crystalFrame(s: CrystalState): Frame {
  return makeFrame(crystalZones(s), s.profiles, { j: s.j, sigma: s.sigma, excess: s.maxExcess })
}

export function junctionFrame(s: JunctionState): Frame {
  return makeFrame(junctionZones(s), s.profiles, { j: s.j.total, Tj: s.Tj, barrier: s.barrier })
}

export function bipolarFrame(s: BipolarState): Frame {
  return makeFrame(bipolarZones(s), s.profiles, {
    jE: s.sign * s.j.E,
    jB: s.sign * s.j.B,
    jC: s.sign * s.j.C,
    alphaT: s.alphaT,
  })
}

export function mosfetFrame(s: MosfetState): Frame {
  return makeFrame(mosfetZones(s), s.profiles, { ID: s.sign * s.ID, IBS: s.sign * s.IBS, a: s.a })
}
