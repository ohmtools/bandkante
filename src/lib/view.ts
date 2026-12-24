import { dilatedWidth, makeFrame, uToX, xToU, type DrawnZone, type Frame } from '@/lib/frame'
import type { Params } from '@/lib/models'
import type { Sim } from '@/lib/sims'
import { bipolarEdges, type BipolarState } from '@/lib/sims/bipolar'
import type { CrystalState } from '@/lib/sims/crystal'
import { depletionEdges, glowStrength, type JunctionState } from '@/lib/sims/junction'
import type { MosfetState } from '@/lib/sims/mosfet'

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
  const { eEdge, bE, bC, cEdge } = bipolarEdges(s)
  if (s.punch) {
    const share = cEdge > eEdge ? (bE - eEdge) / (cEdge - eEdge) : 0.5
    const mid = Math.min(Math.max(a1 + (b2 - a1) * share, a1 + 0.005), b2 - 0.005)
    b1 = mid
    a2 = mid
  } else {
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
  return makeFrame(crystalZones(s), s.profiles, { j: s.j, sigma: s.sigma, U: s.params.U, excess: s.maxExcess, Wg: s.mat.Wg, perUT: 1 / s.mat.UT, lnNi: s.mat.lnNi, eta: s.eq.eta, lnN: s.eq.lnN, lnP: s.eq.lnP, ionized: s.ionized, Dn: s.Dn, L: s.L / s.params.length })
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
    L: s.LB / Math.max(s.wB, 1e-4 * s.params.WB),
    wB: s.wB,
    // shares and junction voltages for the currents lens, in the npn convention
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
    // terminal currents: into the drain, into the substrate, out of the source (IS = ID + IB)
    ID: s.sign * s.ID,
    IB: s.sign * (s.IBS + s.IBD),
    IS: s.sign * (s.Ich + s.IBS),
    Eox: s.Eox,
    a: s.a,
    // applied from outside: cross-section, reading head and pinch-off are computed from it (`at` in the state)
    T: s.params.T,
    UGS: s.params.UGS,
    UDS: s.params.UDS,
    UBS: s.params.UBS,
  })
}

const share = (x: number) => Math.min(1, Math.max(0, x))

/** The cut runs along the channel, between the wells */
export const cutToU = (cut: number) => WELL + (1 - 2 * WELL) * cut
export const uToCut = (u: number) => share((u - WELL) / (1 - 2 * WELL))

const junctionLength = (params: Params) => (params.Wp as number) + (params.Wn as number)

/** Where the lamp stands over the device, `null` in one without a lamp */
export function lampToU(sim: Sim, params: Params, zones: DrawnZone[]): number | null {
  if (sim === 'junction') return xToU(zones, (params.lamp as number) * junctionLength(params))
  return sim === 'crystal' ? (params.lamp as number) : null
}

export const uToLamp = (sim: Sim, params: Params, zones: DrawnZone[], u: number) => share(sim === 'junction' ? uToX(zones, u) / junctionLength(params) : u)

/** Place and wavelength of the light a direct semiconductor gives, as in the picture; while a new device fades in, its own values at once */
export function shownGlow(s: JunctionState, f: Frame, fading: boolean): { u: number; nm: number; light: 'ir' | 'uv' | 'visible' } | null {
  const direct = s.params.material === 'GaAs' || s.params.material === 'GaN'
  const strength = fading ? glowStrength(s) : f.scalars.glow
  if (!direct || strength < 0.05 || s.params.metal) return null
  const nm = (fading ? s.lambda : f.scalars.lambda) * 1e7
  return { u: (f.zones[1].u0 + f.zones[1].u1) / 2, nm, light: nm > 780 ? 'ir' : nm < 380 ? 'uv' : 'visible' }
}
