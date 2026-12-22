// Wie jedes Bauelement im Bild liegt: Gebiete mit festen Plätzen, die RLZ gedehnt (ihre gezeichnete
// Breite wächst mit √(U_D − U), die echte steht in der Maßzeile), die Basis des Transistors mit
// sichtbarer Weite. Daraus das Bild (`Frame`) eines Zustands.
import { dilatedWidth, makeFrame, type DrawnZone, type Frame } from '@/lib/frame'
import { bipolarEdges, type BipolarState } from '@/lib/sims/bipolar'
import type { CrystalState } from '@/lib/sims/crystal'
import { depletionEdges, glowStrength, type JunctionState } from '@/lib/sims/junction'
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
  const w1 = dilatedWidth(s.UD_BE - s.UjBE, 0.06, 0.93)
  const w2 = dilatedWidth(s.UD_BC - s.UjBC, 0.06, 0.72)
  const f1 = s.bBE / s.wBE
  const f2 = s.bBC / s.wBC
  const a1 = Math.max(j1 - w1 * (1 - f1), 0.02)
  let b1 = j1 + w1 * f1
  let a2 = j2 - w2 * f2
  const b2 = j2 + w2 * (1 - f2)
  // Emitter und Kollektor behalten wie im Modell einen neutralen Rest (w_E, w_C): die RLZ reicht nie
  // über die Kontakte hinaus, die Ränder bleiben aufsteigend
  const { eEdge, bE, bC, cEdge } = bipolarEdges(s)
  if (s.punch) {
    // beide RLZ stoßen aneinander: die Grenze im Bild teilt wie die echte (sonst läge die ganze RLZ
    // auf einem Strich und die Bänder fielen dort um 10 eV)
    const share = cEdge > eEdge ? (bE - eEdge) / (cEdge - eEdge) : 0.5
    const mid = Math.min(Math.max(a1 + (b2 - a1) * share, a1 + 0.005), b2 - 0.005)
    b1 = mid
    a2 = mid
  } else {
    // Die gedehnten RLZ dürfen eine Basis, die noch neutral ist, nicht verschlucken: sie bleibt
    // sichtbar, mindestens 15 % ihres Platzes und halb so viel, wie sie wirklich einnimmt
    const minBase = (j2 - j1) * Math.max(0.15, (0.5 * s.wB) / prm.WB)
    const parts = w1 * f1 + w2 * f2
    const room = j2 - j1 - minBase
    if (parts > room) {
      const k = room / parts
      b1 = j1 + w1 * f1 * k
      a2 = j2 - w2 * f2 * k
    }
  }
  return [
    { kind: outer, x0: 0, x1: eEdge, u0: 0, u1: a1 },
    { kind: 'rlz', x0: eEdge, x1: bE, u0: a1, u1: b1 },
    { kind: inner, x0: bE, x1: bC, u0: b1, u1: a2 },
    { kind: 'rlz', x0: bC, x1: cEdge, u0: a2, u1: b2 },
    { kind: outer, x0: cEdge, x1: prm.WE + prm.WB + prm.WC, u0: b2, u1: 1 },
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
  return makeFrame(crystalZones(s), s.profiles, { j: s.j, sigma: s.sigma, excess: s.maxExcess, Wg: s.mat.Wg, perUT: 1 / s.mat.UT, lnNi: s.mat.lnNi, eta: s.eq.eta, lnN: s.eq.lnN, lnP: s.eq.lnP, ionized: s.ionized, Dn: s.Dn, L: s.L / s.params.length })
}

export function junctionFrame(s: JunctionState): Frame {
  return makeFrame(junctionZones(s), s.profiles, { j: s.j.total, Tj: s.Tj, barrier: s.barrier, U: s.params.U, Uj: s.Uj, w: s.w, glow: glowStrength(s), lambda: s.lambda, perUT: 1 / s.mat.UT, lnNi: s.mat.lnNi, Ln: s.p.L / s.p.wNeutral, Lp: s.n.L / s.n.wNeutral })
}

export function bipolarFrame(s: BipolarState): Frame {
  return makeFrame(bipolarZones(s), s.profiles, {
    jE: s.sign * s.j.E,
    jB: s.sign * s.j.B,
    jC: s.sign * s.j.C,
    alphaT: s.alphaT,
    lnNi: s.mat.lnNi,
    L: s.LB / s.wB,
    wB: s.wB,
    // die Anteile und die Spannungen an den Übergängen für die Linse „Ströme“ (Konvention des npn)
    E: s.j.E,
    C: s.j.C,
    nE: s.j.nE,
    nC: s.j.nC,
    pE: s.j.pE,
    pC: s.j.pC,
    rek: s.j.rek,
    genBC: s.j.genBC,
    UjBE: s.UjBE,
    UjBC: s.UjBC,
  })
}

export function mosfetFrame(s: MosfetState): Frame {
  return makeFrame(mosfetZones(s), s.profiles, {
    // Ströme an den Klemmen (Knotenregel: IS = ID + IB): in den Drain, ins Substrat, aus der Source
    ID: s.sign * s.ID,
    IB: s.sign * (s.IBS + s.IBD),
    IS: s.sign * (s.Ich + s.IBS),
    Eox: s.Eox,
    a: s.a,
    // was von außen anliegt: daraus rechnen Querschnitt, Lesekopf und Abschnürung (`at` im Zustand)
    T: s.params.T,
    UGS: s.params.UGS,
    UDS: s.params.UDS,
    UBS: s.params.UBS,
  })
}
