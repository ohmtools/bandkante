// Welche Teilchen jede Simulation zeigt: Mengen am Ort (Majoritäten, Minoritäten) und Ströme
// (Injektion mit Rekombination, Generation, Elektronen von Kontakt zu Kontakt). Die Zahlen folgen
// den berechneten Dichten (Lupe: Logarithmus) und Strömen; die Wege und Orte dem Bild.
import type { Frame } from '@/lib/frame'
import { frameAt, xToU } from '@/lib/frame'
import { dotsFor, type Leg, type Plan, type Population, type Pt, type Stream } from '@/lib/particles'
import type { BipolarState } from '@/lib/sims/bipolar'
import type { CrystalState } from '@/lib/sims/crystal'
import type { JunctionState } from '@/lib/sims/junction'
import type { MosfetState } from '@/lib/sims/mosfet'
import { WELL } from '@/lib/view'

function rnd(n: number): number {
  let x = Math.imul(n ^ 0x2545f491, 0x9e3779b1)
  x ^= x >>> 15
  x = Math.imul(x, 0x85ebca77)
  x ^= x >>> 13
  return (x >>> 0) / 4294967296
}

/** Zahl gleichzeitiger Teilchen eines Stroms aus der Stromdichte, logarithmisch */
function streamCount(j: number, ref = 1e-12, per = 1.1, max = 14): number {
  const a = Math.abs(j)
  if (!(a > ref)) return 0
  return Math.min(max, per * Math.log10(a / ref))
}

/** Tempo einer Drift (Breiten je s) aus einer Geschwindigkeit, logarithmisch */
function driftSpeed(v: number): number {
  const a = Math.abs(v)
  if (a < 1) return 0
  return Math.sign(v) * 0.018 * Math.log10(1 + a / 100)
}

const V0 = 0.12
const V1 = 0.88

function meanOver(fr: Frame, field: 'n' | 'p', u0: number, u1: number): number {
  let s = 0
  const k = 8
  for (let i = 0; i < k; i++) s += Math.log(Math.max(frameAt(fr, field, u0 + ((u1 - u0) * (i + 0.5)) / k), 1e-300))
  return Math.exp(s / k)
}

// --- Halbleiter -----------------------------------------------------------------------------

export function crystalPlan(s: CrystalState, fr: Frame): Plan {
  const prm = s.params
  if (prm.material === 'SiO2') return { pops: [], streams: [] }
  const nType = prm.ND >= prm.NA
  const intrinsic = s.mat.ni > 0.3 * Math.abs(prm.ND - prm.NA)
  const n = s.eq.n
  const p = s.eq.p
  // Eigenleitung: Elektronen und Löcher als Paare an denselben Plätzen. Die Majorität behält dabei ihre
  // Plätze (11 für Elektronen, 13 für Löcher), nur die wenigen Minoritäten ziehen um; sonst sprängen an
  // der Schwelle alle Punkte
  const seedE = nType || !intrinsic ? 11 : 13
  const seedH = !nType || !intrinsic ? 13 : 11
  const pops: Population[] = [
    {
      id: 'e',
      kind: 'e',
      u0: 0.01,
      u1: 0.99,
      v0: V0,
      v1: V1,
      count: dotsFor(n, 1, nType || intrinsic ? 1 : 1),
      drift: -driftSpeed(s.vn),
      enter: intrinsic ? 'pair' : nType ? 'ion' : 'left',
      seed: seedE,
    },
    {
      id: 'h',
      kind: 'h',
      u0: 0.01,
      u1: 0.99,
      v0: V0,
      v1: V1,
      count: dotsFor(p, 1, 1),
      drift: driftSpeed(s.vp),
      enter: intrinsic ? 'pair' : !nType ? 'ion' : 'left',
      seed: seedH,
    },
  ]
  const streams: Stream[] = []
  // thermische Generation und Rekombination: ein Paar entsteht, läuft auseinander und wieder zusammen
  // bei U > 0 liegt der Pluspol links: dorthin laufen die Elektronen der Paare
  const eSide = prm.U > 0 ? -1 : 1
  streams.push(blink('gr', 0.5, 0.5, 0.45, 1, 0.08, eSide))
  if (s.lightOn) {
    const center = prm.lamp
    const half = s.coneHalf
    const ex = fr.scalars.excess ?? s.maxExcess
    const count = Math.min(10, Math.max(1, 1.2 * Math.log10(Math.max(ex, 1e8) / 1e8)))
    // Drift verschiebt den Ort der Rekombination wie die Minoritäten: Löcher (n-Typ) in Feldrichtung,
    // Elektronen (p-Typ) dagegen
    const shift = Math.sign(s.muAmbi) * Math.max(-0.25, Math.min(0.25, prm.U / 40))
    streams.push(blink('light', center, half, 0.06, count, 0.35, eSide, shift))
  }
  return { pops, streams }
}

/**
 * Paare: entstehen in [c − half, c + half], laufen auseinander (das Elektron nach `eSide`) und
 * rekombinieren wieder, alles im Bauelement
 */
function blink(id: string, center: number, half: number, spread: number, count: number, rate: number, eSide: 1 | -1, shift = 0): Stream {
  const inside = (u: number) => Math.min(0.98, Math.max(0.02, u))
  return {
    id,
    count,
    rate,
    genAt: true,
    recAt: true,
    legs: (slot) => {
      const g: Pt = { u: inside(center + (rnd(slot) * 2 - 1) * half), v: V0 + (V1 - V0) * rnd(slot + 7) }
      const r: Pt = { u: inside(g.u + shift + (rnd(slot + 3) - 0.5) * spread), v: V0 + (V1 - V0) * rnd(slot + 9) }
      const a = eSide * spread * (0.5 + rnd(slot + 5))
      return [
        { kind: 'e', path: [g, { u: inside(g.u + a), v: g.v - 0.08 }, r], wiggle: 0.01 },
        { kind: 'h', path: [g, { u: inside(g.u - a), v: g.v + 0.08 }, r], wiggle: 0.01 },
      ]
    },
  }
}

// --- pn-Übergang ----------------------------------------------------------------------------

export function junctionPlan(s: JunctionState, fr: Frame): Plan {
  const prm = s.params
  const [zp, zr, zn] = fr.zones
  const a = zr.u0
  const b = zr.u1
  const pops: Population[] = []
  // im Metall gibt es keine Löcher: sie kommen und gehen an seinem Rand
  const contactL: Pt = { u: prm.metal ? a : 0, v: 0.5 }
  const contactR: Pt = { u: 1, v: 0.5 }
  if (!prm.metal) {
    pops.push({ id: 'pH', zone: 0, kind: 'h', u0: 0.01, u1: a, v0: V0, v1: V1, count: dotsFor(meanOver(fr, 'p', zp.u0, zp.u1), zp.u1 - zp.u0 + 0.3), drift: 0, enter: 'left' })
    pops.push({ id: 'pE', zone: 0, kind: 'e', u0: 0.01, u1: a, v0: V0, v1: V1, count: dotsFor(meanOver(fr, 'n', zp.u0, zp.u1), 0.6, 1), drift: 0, enter: 'right', from: contactR })
  }
  pops.push({ id: 'nE', zone: 2, kind: 'e', u0: b, u1: 0.99, v0: V0, v1: V1, count: dotsFor(meanOver(fr, 'n', zn.u0, zn.u1), zn.u1 - zn.u0 + 0.3), drift: 0, enter: 'right' })
  pops.push({ id: 'nH', zone: 2, kind: 'h', u0: b, u1: 0.99, v0: V0, v1: V1, count: dotsFor(meanOver(fr, 'p', zn.u0, zn.u1), 0.6, 1), drift: 0, enter: 'left', from: contactL })
  const streams: Stream[] = []
  const js = fr.scalars
  void js
  const diffN = s.j.diffN
  const diffP = s.j.diffP
  // Injektion in Durchlass: Elektronen vom rechten Kontakt rekombinieren im p-Gebiet mit Löchern vom
  // linken; Löcher entsprechend im n-Gebiet. Der Ort folgt dem Profil (e-Funktion mit L).
  const Lp = Math.min(1, s.p.L / s.p.wNeutral) * (zp.u1 - zp.u0)
  const Ln = Math.min(1, s.n.L / s.n.wNeutral) * (zn.u1 - zn.u0)
  if (!prm.metal && diffP > 0) streams.push(recStream('injP', streamCount(diffP), contactR, contactL, (k) => Math.max(zp.u0 + 0.01, a - Lp * -Math.log(1 - 0.9 * rnd(k)))))
  // Schottky: der Strom sind Elektronen, die über die Barriere ins Metall laufen (rückwärts aus dem
  // Metall heraus); die Löcherinjektion zeigt nur ihren echten, winzigen Anteil daran
  const therm = s.j.therm
  if (prm.metal && therm !== 0) {
    const metalEdge: Pt = { u: a, v: 0.5 }
    streams.push(therm > 0 ? flowStream('therm', streamCount(therm), contactR, metalEdge, 'e') : flowStream('therm', streamCount(therm), metalEdge, contactR, 'e'))
  }
  // Bei der Schottky-Diode tragen die Elektronen fast den ganzen Strom: Löcher und RLZ bekommen nur
  // ihren Anteil an den Teilchen (beim pn-Übergang jeder Anteil nach seinem Logarithmus)
  const total = Math.max(Math.abs(s.j.total), 1e-300)
  const share = (j: number, own: number) => (prm.metal ? streamCount(s.j.total) * Math.min(1, Math.abs(j) / total) : own)
  const injN = share(diffN, streamCount(diffN))
  if (diffN > 0 && injN > 0) streams.push(recStream('injN', injN, contactR, contactL, (k) => Math.min(zn.u1 - 0.01, b + Ln * -Math.log(1 - 0.9 * rnd(k)))))
  const rlzN = share(s.j.rlz, streamCount(s.j.rlz, 1e-12, 0.8, 6))
  if (s.j.rlz > 0 && rlzN > 0) streams.push(recStream('rlz', rlzN, contactR, contactL, (k) => a + (b - a) * rnd(k)))
  if (s.j.tunnel > 0) streams.push(recStream('tunnel', streamCount(s.j.tunnel, 1e-9, 1.4), contactR, contactL, (k) => a + (b - a) * (0.4 + 0.2 * rnd(k))))
  // Sperr: Generation in der RLZ (und Durchbruch), Licht
  const gen = Math.abs(Math.min(0, s.j.rlz)) + Math.abs(Math.min(0, diffN + diffP))
  const genN = share(gen, streamCount(gen, 1e-12, 0.6, 4))
  if (prm.U < 0 && gen > 0 && genN > 0) streams.push(genStream('gen', genN, () => a + (b - a) * 0.5, a, b, contactL, contactR))
  if (s.j.breakdown < 0) streams.push(genStream('br', streamCount(s.j.breakdown, 1e-9, 1.6), (k) => a + (b - a) * rnd(k), a, b, contactL, contactR))
  if (s.lightOn) {
    const len = prm.Wp + prm.Wn
    // im Metall entstehen keine Paare: dort beginnt der Kegel erst an seinem Rand
    const c0 = Math.max(contactL.u, xToU(fr.zones, (prm.lamp - s.coneHalf) * len))
    const c1 = Math.max(c0, xToU(fr.zones, (prm.lamp + s.coneHalf) * len))
    streams.push(genStream('light', streamCount(s.j.photo, 1e-9, 1.4), (k) => c0 + (c1 - c0) * rnd(k), a, b, contactL, contactR))
  }
  return { pops, streams }
}

function recStream(id: string, count: number, eFrom: Pt, hFrom: Pt, at: (k: number) => number): Stream {
  return {
    id,
    count,
    rate: 0.3,
    recAt: true,
    legs: (slot) => {
      const r: Pt = { u: at(slot), v: V0 + (V1 - V0) * rnd(slot + 1) }
      return [
        { kind: 'e', path: [{ ...eFrom, v: r.v }, r], wiggle: 0.01 },
        { kind: 'h', path: [{ ...hFrom, v: r.v }, r], wiggle: 0.01 },
      ]
    },
  }
}

/** Träger einer Art laufen von einem Kontakt zum anderen (Majoritäten, kein Partner) */
function flowStream(id: string, count: number, from: Pt, to: Pt, kind: 'e' | 'h'): Stream {
  return {
    id,
    count,
    rate: 0.4,
    legs: (slot) => {
      const v = V0 + (V1 - V0) * rnd(slot + 3)
      return [{ kind, path: [{ ...from, v }, { ...to, v }], wiggle: 0.01 }]
    },
  }
}

function genStream(id: string, count: number, at: (k: number) => number, a: number, b: number, hTo: Pt, eTo: Pt): Stream {
  void a
  void b
  return {
    id,
    count,
    rate: 0.3,
    genAt: true,
    legs: (slot) => {
      const g: Pt = { u: at(slot), v: V0 + (V1 - V0) * rnd(slot + 2) }
      return [
        { kind: 'e', path: [g, { ...eTo, v: g.v }], wiggle: 0.008 },
        { kind: 'h', path: [g, { ...hTo, v: g.v }], wiggle: 0.008 },
      ]
    },
  }
}

// --- Bipolartransistor ------------------------------------------------------------------------

/** Anteil, der sichtbar rekombiniert: mindestens 1 von 20 */
export function shownRecombination(alphaT: number): { shown: number; real: number; exaggerated: boolean } {
  const real = Math.max(0, Math.min(1, 1 - alphaT))
  const shown = Math.max(real, 0.05)
  return { shown, real, exaggerated: real < 0.05 }
}

/**
 * Welcher Übergang injiziert (der mit der größeren Spannung: normal BE, invers BC), was er in die Basis
 * schickt und welcher Anteil davon am anderen ankommt. Im inversen Betrieb ist `alphaT` = nC/nE der
 * Kehrwert davon.
 */
export function injection(s: { UjBE: number; UjBC: number; j: { nE: number; nC: number } }): { inverse: boolean; injected: number; alpha: number } {
  const inverse = s.UjBC > s.UjBE
  const injected = inverse ? s.j.nC : s.j.nE
  return { inverse, injected, alpha: injected !== 0 ? (inverse ? s.j.nE : s.j.nC) / injected : 0 }
}

export function bipolarPlan(s: BipolarState, fr: Frame): Plan {
  const prm = s.params
  const npn = prm.type === 'npn'
  const maj: 'e' | 'h' = npn ? 'e' : 'h'
  const min: 'e' | 'h' = npn ? 'h' : 'e'
  const [ze, , zb, , zc] = fr.zones
  const uBase = (zb.u0 + zb.u1) / 2
  const baseContact: Pt = { u: uBase, v: 1 }
  const fieldMaj = npn ? 'n' : 'p'
  const fieldMin = npn ? 'p' : 'n'
  const pops: Population[] = [
    { id: 'E', zone: 0, kind: maj, u0: 0.01, u1: ze.u1, v0: V0, v1: V1, count: dotsFor(meanOver(fr, fieldMaj, ze.u0, ze.u1), 0.6), drift: 0, enter: 'left' },
    { id: 'Em', zone: 0, kind: min, u0: 0.01, u1: ze.u1, v0: V0, v1: V1, count: 1, drift: 0, enter: 'pair' },
    { id: 'B', zone: 2, kind: min, u0: zb.u0, u1: Math.max(zb.u0 + 0.002, zb.u1), v0: V0, v1: 0.8, count: zb.u1 - zb.u0 > 0.005 ? dotsFor(meanOver(fr, fieldMin, zb.u0, zb.u1), 0.5) : 0, drift: 0, enter: 'left', from: baseContact },
    { id: 'C', zone: 4, kind: maj, u0: zc.u0, u1: 0.99, v0: V0, v1: V1, count: dotsFor(meanOver(fr, fieldMaj, zc.u0, zc.u1), 0.5), drift: 0, enter: 'right' },
    { id: 'Cm', zone: 4, kind: min, u0: zc.u0, u1: 0.99, v0: V0, v1: V1, count: 1, drift: 0, enter: 'pair' },
  ]
  const streams: Stream[] = []
  const left: Pt = { u: 0, v: 0.45 }
  const right: Pt = { u: 1, v: 0.45 }
  const { inverse, injected, alpha } = injection(s)
  const forward = !inverse
  const runners = Math.min(35, Math.max(0, 4 * Math.log10(Math.max(Math.abs(injected), 1e-12) / 1e-9)))
  const rec = shownRecombination(alpha)
  const L = Math.max(1e-6, Math.min(4, s.LB / Math.max(s.wB, 1e-7)))
  if (runners > 0 && !s.punch) {
    streams.push({
      id: 'run',
      count: runners,
      rate: 0.35,
      legs: (slot) => {
        const v = 0.2 + 0.55 * rnd(slot)
        const recombines = rnd(slot + 11) < rec.shown
        const from = forward ? left : right
        const to = forward ? right : left
        const enterBase = forward ? zb.u0 : zb.u1
        const leaveBase = forward ? zb.u1 : zb.u0
        if (recombines) {
          // Ort nach dem Profil: bei langer Basis nahe am injizierenden Übergang
          const xi = rnd(slot + 13)
          const d = Math.min(1, -L * Math.log(1 - xi * (1 - Math.exp(-1 / L))))
          const r: Pt = { u: enterBase + (leaveBase - enterBase) * d, v: v + 0.1 }
          return [
            { kind: maj, path: [{ ...from, v }, { u: enterBase, v }, r], wiggle: 0.02 },
            { kind: min, path: [baseContact, { u: r.u, v: 0.85 }, r], wiggle: 0.01 },
          ]
        }
        return [{ kind: maj, path: [{ ...from, v }, { u: enterBase, v }, { u: leaveBase, v: v + 0.05 }, { ...to, v: v + 0.05 }], wiggle: 0.02 }]
      },
      recAt: false,
    })
    // ② Löcher aus der Basis in das injizierende Gebiet (übertrieben oft) und ④ Paare in der RLZ des
    // anderen Übergangs, nur wenn er sperrt (in Durchlass entstehen dort keine)
    const [from, edge, away] = forward ? [left, ze.u1, 0] : [right, zc.u0, 1]
    streams.push({
      id: 'two',
      count: 1,
      rate: 0.12,
      recAt: true,
      legs: (slot) => {
        const r: Pt = { u: away + (edge - away) * (0.3 + 0.5 * rnd(slot)), v: 0.3 + 0.4 * rnd(slot + 1) }
        return [
          { kind: maj, path: [{ ...from, v: r.v }, r], wiggle: 0.01 },
          { kind: min, path: [baseContact, { u: uBase, v: 0.7 }, { u: edge, v: r.v }, r], wiggle: 0.01 },
        ]
      },
    })
    if ((forward ? s.UBC : prm.UBE) < 0) {
      const zone = fr.zones[forward ? 3 : 1]
      const to = forward ? right : left
      const uOut = forward ? zb.u1 - 0.01 : zb.u0 + 0.01
      streams.push({
        id: 'four',
        count: 1,
        rate: 0.1,
        genAt: true,
        legs: (slot) => {
          const g: Pt = { u: (zone.u0 + zone.u1) / 2, v: 0.3 + 0.4 * rnd(slot) }
          return [
            { kind: maj, path: [g, { ...to, v: g.v }], wiggle: 0.01 },
            { kind: min, path: [g, { u: uOut, v: 0.8 }, baseContact], wiggle: 0.01 },
          ]
        },
      })
    }
  }
  if (s.punch && Math.abs(s.j.E) > 0) {
    streams.push({
      id: 'punch',
      count: 12,
      rate: 0.6,
      legs: (slot) => {
        const v = 0.2 + 0.6 * rnd(slot)
        return [{ kind: maj, path: [{ ...left, v }, { ...right, v }], wiggle: 0.01 }]
      },
    })
  }
  return { pops, streams }
}

// --- MOSFET ---------------------------------------------------------------------------------

/** Oberfläche des Halbleiters bei einem Drittel der Höhe */
export const SURFACE = 1 / 3

export function mosfetPlan(s: MosfetState, fr: Frame): Plan {
  void fr
  const prm = s.params
  const nfet = prm.type === 'nfet'
  const car: 'e' | 'h' = nfet ? 'e' : 'h'
  const sub: 'e' | 'h' = nfet ? 'h' : 'e'
  const top = SURFACE + 0.04
  // Kontakte von Source und Drain: die Mitte ihrer Flächen an der Oberfläche (draw/device.ts)
  const sourcePad: Pt = { u: WELL * 0.45, v: SURFACE }
  const drainPad: Pt = { u: 1 - WELL * 0.45, v: SURFACE }
  const pops: Population[] = [
    { id: 'S', kind: car, u0: 0.02, u1: WELL - 0.02, v0: top, v1: 0.62, count: 7, drift: 0, enter: 'left', from: sourcePad },
    { id: 'D', kind: car, u0: 1 - WELL + 0.02, u1: 0.98, v0: top, v1: 0.62, count: 7, drift: 0, enter: 'right', from: drainPad },
    { id: 'B', kind: sub, u0: 0.03, u1: 0.97, v0: 0.72, v1: 0.95, count: 9, drift: 0, enter: 'left', from: { u: 0.5, v: 1 } },
  ]
  // Akkumulation: Löcher unter dem Gate. Immer im Plan (sonst 0), damit sie aus dem Substrat kommen und
  // dorthin gehen statt aufzutauchen und zu verschwinden
  const st = s.cross?.state
  pops.push({ id: 'acc', kind: sub, u0: WELL, u1: 1 - WELL, v0: top, v1: top + 0.06, count: st === 'accumulation' ? 6 : 0, drift: 0, enter: 'left', from: { u: 0.5, v: 1 } })
  const streams: Stream[] = []
  const I = Math.abs(s.Ich)
  const count = Math.min(16, Math.max(0, 2.2 * Math.log10(Math.max(I, 1e-18) / 1e-12)))
  if (count > 0) {
    const fwd = s.Ich >= 0
    const sat = prm.UDS > s.UDSsat && s.a > 0
    const pinch = sat ? WELL + (1 - 2 * WELL) * (1 - s.dL / prm.L) : 1 - WELL
    streams.push({
      id: 'ch',
      count,
      rate: 0.3,
      legs: (slot) => {
        const v = top + 0.015 + 0.03 * rnd(slot)
        // vom Kontakt der Source durch die Wanne, den Kanal entlang und in den Kontakt des Drains
        const a: Pt = sourcePad
        const b: Pt = drainPad
        const ia: Pt = { u: WELL * 0.5, v: top + 0.08 }
        const ib: Pt = { u: 1 - WELL * 0.5, v: top + 0.08 }
        const path = fwd ? [a, ia, { u: WELL, v }, { u: pinch, v }, { u: 1 - WELL, v: v + 0.06 }, ib, b] : [b, ib, { u: 1 - WELL, v }, { u: WELL, v }, ia, a]
        return [{ kind: car, path, wiggle: 0.004 } satisfies Leg]
      },
    })
  }
  // Sperrstrom des Drain-Übergangs: Paare entstehen in der RLZ unter der Wanne und laufen auseinander
  if (s.IBD < -1e-13) {
    streams.push({
      id: 'diodeGen',
      count: Math.min(10, 1.5 * Math.log10(-s.IBD / 1e-14)),
      rate: 0.3,
      genAt: true,
      legs: (slot) => {
        const g: Pt = { u: 1 - WELL * (0.3 + 0.6 * rnd(slot)), v: 0.73 + 0.04 * rnd(slot + 1) }
        return [
          { kind: car, path: [g, { u: g.u, v: 0.5 }, drainPad], wiggle: 0.005 },
          { kind: sub, path: [g, { u: 0.5 + 0.3 * rnd(slot + 2), v: 1 }], wiggle: 0.005 },
        ]
      },
    })
  }
  if (s.IBD > 1e-13) {
    streams.push({
      id: 'diode',
      count: Math.min(10, 1.5 * Math.log10(s.IBD / 1e-14)),
      rate: 0.3,
      recAt: true,
      legs: (slot) => {
        const r: Pt = { u: 1 - WELL * (0.3 + 0.6 * rnd(slot)), v: 0.55 + 0.1 * rnd(slot + 1) }
        return [
          { kind: car, path: [{ u: 1 - WELL * 0.5, v: top }, r], wiggle: 0.005 },
          { kind: sub, path: [{ u: 0.5 + 0.3 * rnd(slot + 2), v: 1 }, r], wiggle: 0.005 },
        ]
      },
    })
  }
  return { pops, streams }
}
