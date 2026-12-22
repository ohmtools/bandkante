// Halbleiter auf der Werkbank.
import { fmtQ } from '@/components/bench/fields'
import { m } from '@/i18n'
import { cv, MATERIALS, type Constants } from '@/lib/constants'
import { drawBar } from '@/lib/draw/device'
import { drawBands, drawDensities, drawOccupancy } from '@/lib/draw/lens'
import { frameAt } from '@/lib/frame'
import { formatNumber } from '@/lib/format'
import { crystalPlan } from '@/lib/plans'
import { driftVelocity, materialAt, mobility } from '@/lib/physics/semiconductor'
import { CRYSTAL_U } from '@/lib/sims/common'
import {
  CRYSTAL_INITIAL,
  crystalAtT,
  detectCrystal,
  evaluateCrystal,
  type CrystalParams,
  type CrystalState,
} from '@/lib/sims/crystal'
import { crystalFrame } from '@/lib/view'
import { voltageTicks } from '@/sims/junction'
import { lensAxes } from '@/sims/axes'
import type { ChartSpec, Params, SimUI } from '@/sims/types'

const P = (p: Params) => p as unknown as CrystalParams

export const crystalUI: SimUI<CrystalState> = {
  sim: 'crystal',
  initial: CRYSTAL_INITIAL as unknown as Params,
  evaluate: (p, c, opts) => evaluateCrystal(P(p), c, opts),
  detect: detectCrystal,
  frame: crystalFrame,
  plan: crystalPlan,
  tauMain: (s) => s.tauMain,
  values: (s, c) => ({
    T: s.params.T,
    ND: s.params.ND,
    NA: s.params.NA,
    tau0: s.params.tau0,
    UT: s.mat.UT,
    kT: s.mat.UT,
    ni: s.mat.ni,
    NLT: s.mat.NL,
    NVT: s.mat.NV,
    n: s.eq.n,
    p: s.eq.p,
    NDp: s.eq.NDp,
    NAm: s.eq.NAm,
    dnMean: s.meanExcess,
    vn: s.vn,
    vp: s.vp,
    n0: s.eq.n,
    p0: s.eq.p,
    mun: s.mun,
    mup: s.mup,
    Dn: s.Dn,
    Dp: s.Dp,
    tau: s.tau,
    Ldiff: s.L,
    Da: (s.L * s.L) / s.tau,
    sigma: s.sigma,
    j: s.j,
    E: s.E,
    Wg: s.mat.Wg,
    q: cv(c, 'q'),
  }),
  lenses: ['bands', 'densities'],
  charts: ['densityT', 'sigmaT', 'drift', 'mobility', 'gaps'],
  head: [
    { kind: 'slider', key: 'ND', label: () => m.donors, swatch: () => 'n' },
    { kind: 'lamp' },
    { kind: 'slider', key: 'NA', label: () => m.acceptors, swatch: () => 'p' },
  ],
  tiles: [{ kind: 'material' }, { kind: 'lifetime' }],
  handles: [{ key: 'length', edge: 0, side: 'right', label: () => m.quantityNames.length }],
  sources: [{ key: 'U', at: 'center', label: () => m.voltage }],
  badges: [
    { scalar: 'sigma', quantity: 'sigma', formula: 'sigma', at: 'left', prefix: 'σ' },
    { scalar: 'j', quantity: 'j', formula: 'jCrystal', at: 'right', prefix: 'j' },
  ],
  lensHint: (s, lens) => (lens === 'bands' && s.params.U !== 0 ? m.notToScale : null),
  newDevice: (a, b) => ['material', 'ND', 'NA', 'length'].some((k) => a[k] !== b[k]),
  drawDevice: (d, s) => {
    const prm = s.params
    const mixed = prm.ND > 0 && prm.NA > 0
    const frozen = 1 - d.frame.scalars.ionized
    let k = 0
    drawBar(d.ctx, d.pal, {
      W: d.W,
      H: d.H,
      frame: d.frame,
      dots: d.dots,
      flashes: d.flashes,
      ions: () => {
        if (prm.material === 'SiO2' || (prm.ND === 0 && prm.NA === 0)) return null
        k++
        const kind: 'A' | 'D' = mixed ? (k % 2 ? 'D' : 'A') : prm.ND > 0 ? 'D' : 'A'
        // ausgefroren: neutrale Störstellen mit gebundenem Träger
        if (frozen > 0.02 && ((k * 0.618) % 1) < frozen) return 'N'
        return kind
      },
      light: prm.light > 0 ? { u: prm.lamp, half: s.coneHalf, strength: s.lightOn ? prm.light : prm.light * 0.3 } : undefined,
      readhead: d.readhead,
      fade: d.fade,
    })
  },
  drawLens: (l, s) => {
    const base = { W: l.W, H: l.H, frame: l.frame, shadows: l.shadows, edges: [], readhead: l.readhead, axes: lensAxes({ y: m.axis.energyLeft }) }
    const prm = s.params
    // Werte des gezeigten Bilds: sie gleiten mit der Uhr
    const v = l.frame.scalars
    if (l.lens === 'bands') {
      const levels = prm.material === 'SiO2' ? undefined : { donor: prm.ND > 0 ? s.eq.dWD || undefined : undefined, acceptor: prm.NA > 0 ? s.eq.dWA || undefined : undefined }
      const w = Math.min(130, l.W * 0.2)
      drawBands(l.ctx, l.pal, { ...base, dots: l.dots, levels, labelX: w + 16 })
      drawOccupancy(l.ctx, l.pal, 8, 8, w, l.H - 16, { Wg: v.Wg, eta: v.eta, kT: 1 / v.perUT, lnN: v.lnN, lnP: v.lnP }, m.axis.occupancy)
    } else drawDensities(l.ctx, l.pal, { ...base, axes: lensAxes({ y: m.axis.densities }), ni: Math.exp(v.lnNi), lengths: s.lightOn ? [{ u: prm.lamp, len: Math.min(0.5, v.L), label: 'L', dir: 1 }] : [] })
  },
  stored: {
    needed: (from, to) => {
      // ohne Licht ändert der Ort der Lampe nichts
      const a = from.params
      const b = to.params
      if (b.material === 'SiO2') return false
      return from.lightOn !== to.lightOn || (to.lightOn && (a.light !== b.light || a.lamp !== b.lamp))
    },
    regions: (to) => {
      const nType = to.eq.n >= to.eq.p
      return [{ key: 'bar', u0: 0, u1: 1, major0: nType ? to.eq.n : to.eq.p, minor0: nType ? to.eq.p : to.eq.n, minorField: nType ? 'p' : 'n' }]
    },
  },
  rows: (s) => [
    // Majorität aus der Neutralität, Minorität aus n·p = n_i² (im Isolator wäre das 0²/0: beide aus der
    // Neutralität). Mit Licht heißen sie „im Gleichgewicht“: die Linse zeigt dann mehr
    { quantity: s.lightOn ? 'n0' : 'n', formula: s.eq.n >= s.eq.p ? 'nMaj' : 'nMin', value: s.eq.n },
    { quantity: s.lightOn ? 'p0' : 'p', formula: s.eq.n >= s.eq.p && s.eq.n > 0 ? 'pMin' : 'pMaj', value: s.eq.p },
    { quantity: 'ni', formula: 'ni', value: s.mat.ni },
  ],
  marks: (s, c, key) => {
    if (key !== 'T' || s.params.material === 'SiO2') return []
    const prm = s.params
    const out: { key: string; at: number; label: string }[] = []
    let freezeEnd = NaN
    let intrinsic = NaN
    for (let T = 50; T <= 800; T += 5) {
      const st = evaluateCrystal({ ...prm, T, light: 0, U: 0 }, c, { quick: true })
      const det = detectCrystal(st, c)
      if (Number.isNaN(freezeEnd) && st.ionized >= cv(c, 'thFreeze')) freezeEnd = T
      if (Number.isNaN(intrinsic) && det.case === 'intrinsic') intrinsic = T
    }
    if (freezeEnd > 50) out.push({ key: 'freezeEnd', at: freezeEnd, label: m.marks.freezeEnd })
    if (Number.isFinite(intrinsic) && intrinsic > 50) out.push({ key: 'intrinsicStart', at: intrinsic, label: m.marks.intrinsicStart })
    return out
  },
  drag: { key: 'lamp', zone: () => [0, 1] },
  badgeAt: () => ({ u: 0.5, bottom: false }),
  readout: (s, f, u, lens) => {
    const out: { q: string; v: number }[] = [
      { q: 'n', v: frameAt(f, 'n', u) },
      { q: 'p', v: frameAt(f, 'p', u) },
      { q: 'E', v: frameAt(f, 'E', u) },
    ]
    if (lens === 'bands') out.push({ q: 'WL−WF', v: frameAt(f, 'WL', u) - frameAt(f, 'WFn', u) })
    if (lens === 'densities' && s.lightOn) {
      // j_n = q·D_n·dn/dx aus dem gezeigten Bild, zwischen den Nachbarn der nächsten Stützstelle
      const N = f.u.length - 1
      const i = Math.round(u * N)
      const [a, b] = [Math.max(0, i - 1), Math.min(N, i + 1)]
      out.push({ q: 'j_n,diff', v: (s.q * f.scalars.Dn * (f.n[b] - f.n[a])) / ((f.u[b] - f.u[a]) * s.params.length) })
    }
    return out
  },
  chart: (key, s, p, c) => crystalChart(key, s, P(p), c),
  mapPairs: [
    // Ausfrieren, Erschöpfung, Eigenleitung über der Temperatur (S. 49–50); Kompensation
    ['T', 'ND'],
    ['T', 'NA'],
    ['ND', 'NA'],
    // Feld = U/l: Ohm oder Sättigung der Driftgeschwindigkeit (S. 60, 72)
    ['U', 'length'],
    // Photonenenergie gegen W_g, Injektion gegen Dotierung und Lebensdauer (S. 83–89)
    ['light', 'hnu'],
    ['light', 'ND'],
    ['light', 'NA'],
    ['light', 'tau0'],
  ],
  mapDefault: ['T', 'ND'],
}

function crystalChart(key: string, s: CrystalState, prm: CrystalParams, c: Constants): ChartSpec {
  const name = m.charts[key]
  // Im Isolator ist jede Kurve 0: feste Achsen statt erfundener Zehnerpotenzen, der Punkt am unteren Rand
  const insulator = prm.material === 'SiO2'
  switch (key) {
    case 'densityT':
    case 'sigmaT': {
      const xs: number[] = []
      // die Majoritäten: nur sie zeigen Ausfrieren, Plateau und Eigenleitung
      const major = prm.NA > prm.ND ? 'p' : 'n'
      const ys: number[] = []
      const ni: number[] = []
      const sg: number[] = []
      for (let T = 50; T <= 800; T += 10) {
        const r = crystalAtT(prm, c, T)
        xs.push(1000 / T)
        ys.push(r[major])
        ni.push(r.ni)
        sg.push(r.sigma)
      }
      const here = crystalAtT(prm, c, prm.T)
      const ticks = [300, 100, 50].map((T) => ({ v: 1000 / T, text: `${T} K` }))
      // Kurven und Punkt gelten im Gleichgewicht, der Überschuss durch das Licht kommt nicht dazu
      const note = s.lightOn ? m.withoutLight : undefined
      const dark = note ? ` (${note})` : ''
      if (key === 'densityT') {
        return {
          x: { label: m.axis.temperatureInv, ticks },
          // jeder Schatten zeigt seine eigenen Majoritäten: die Achse gilt für n und p
          y: { label: m.axis.majorities, log: true, min: 1e6, max: insulator ? 1e20 : undefined },
          series: [
            { x: xs, y: ys, color: major === 'n' ? 'el' : 'ho', width: 2, label: major },
            { x: xs, y: ni, color: 'ring', dashed: true, label: 'n_i' },
          ],
          point: { x: 1000 / prm.T, y: here[major] },
          note,
          description: m.chartDescription(name, `T = ${fmtQ(prm.T, 'T')}, ${major} = ${fmtQ(here[major], major)}, n_i = ${fmtQ(here.ni, 'ni')}${dark}`),
        }
      }
      return {
        x: { label: m.axis.temperatureInv, ticks },
        y: { label: `${m.axis.conductivity} σ in S/cm`, log: true, min: 1e-12, max: insulator ? 1e4 : undefined },
        series: [{ x: xs, y: sg, color: 'fg', width: 2 }],
        point: { x: 1000 / prm.T, y: here.sigma },
        note,
        description: m.chartDescription(name, `σ = ${fmtQ(here.sigma, 'sigma')}${dark}`),
      }
    }
    case 'drift': {
      const xs: number[] = []
      const vn: number[] = []
      const vp: number[] = []
      const N = prm.ND + prm.NA
      const mun = mobility(c, prm.material, 'n', N, prm.T)
      const mup = mobility(c, prm.material, 'p', N, prm.T)
      for (let i = 0; i <= 60; i++) {
        const E = 10 ** (1 + (5 * i) / 60)
        xs.push(E)
        vn.push(driftVelocity(c, prm.material, 'n', mun, E))
        vp.push(driftVelocity(c, prm.material, 'p', mup, E))
      }
      const E = Math.max(Math.abs(s.E), 10)
      return {
        x: { label: `${m.axis.field} E in V/cm`, log: true },
        y: { label: `${m.axis.driftVelocity} v_D in cm/s`, log: true, ...(insulator && { min: 1e3, max: 1e8 }) },
        series: [
          { x: xs, y: vn, color: 'el', width: 2, label: m.electrons },
          { x: xs, y: vp, color: 'ho', width: 2, label: m.holes },
        ],
        point: { x: E, y: insulator ? 1e3 : Math.abs(driftVelocity(c, prm.material, 'n', mun, E)) },
        description: m.chartDescription(name, `E = ${fmtQ(s.E, 'E')}, v_n = ${formatNumber(s.vn)} cm/s`),
      }
    }
    case 'mobility': {
      const xs: number[] = []
      const un: number[] = []
      const up: number[] = []
      for (let i = 0; i <= 60; i++) {
        const N = 10 ** (13 + (7 * i) / 60)
        xs.push(N)
        un.push(mobility(c, prm.material, 'n', N, prm.T))
        up.push(mobility(c, prm.material, 'p', N, prm.T))
      }
      const N = Math.max(prm.ND + prm.NA, 1e13)
      return {
        x: { label: `${m.axis.doping} N in cm⁻³`, log: true },
        y: { label: `${m.axis.mobility} μ in cm²/(V·s)`, log: true, ...(insulator && { min: 1, max: 1e4 }) },
        series: [
          { x: xs, y: un, color: 'el', width: 2, label: 'μ_n' },
          { x: xs, y: up, color: 'ho', width: 2, label: 'μ_p' },
        ],
        point: { x: N, y: insulator ? 1 : mobility(c, prm.material, 'n', N, prm.T) },
        note: m.atT(fmtQ(prm.T, 'T')),
        description: m.chartDescription(name, `μ_n = ${formatNumber(s.mun)}, μ_p = ${formatNumber(s.mup)} cm²/(V·s)`),
      }
    }
    default: {
      const bars = MATERIALS.map((mat) => ({ label: mat === 'SiO2' ? 'SiO₂' : mat, v: materialAt(c, mat, 300).Wg, color: (mat === 'SiO2' ? 'ring' : 'fg') as 'fg' | 'ring', highlight: mat === prm.material }))
      bars.splice(5, 0, { label: 'Si₃N₄', v: 5.1, color: 'ring' as const, highlight: false })
      return {
        x: { label: m.material },
        y: { label: `${m.axis.bandGap} W_g in eV`, min: 0, max: 9 },
        series: [],
        bars,
        guides: [{ y: 4, text: m.metalLimit }],
        description: m.chartDescription(name, bars.map((b) => `${b.label} ${formatNumber(b.v)} eV`).join(', ')),
      }
    }
  }
}

export const crystalVoltageTicks = () => voltageTicks(CRYSTAL_U, [-20, -5, 0, 5, 20])
