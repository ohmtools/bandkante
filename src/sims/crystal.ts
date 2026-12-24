import { m } from '@/i18n'
import type { ChartSpec } from '@/lib/chart'
import { cv, MATERIALS, type Constants } from '@/lib/constants'
import { drawBar } from '@/lib/draw/device'
import { drawBands, drawDensities, drawOccupancy } from '@/lib/draw/lens'
import { fermiDistance, frameAt, shownDensity } from '@/lib/frame'
import { formatNumber, formatQuantity } from '@/lib/format'
import { majorityFormula } from '@/lib/formulas'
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
import type { Params, SimUI } from '@/sims/types'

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
    WLF: s.mat.Wg - s.eq.eta,
    WFV: s.eq.eta,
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
  handles: [{ key: 'length', zone: 0, side: 'right', label: () => m.quantityNames.length }],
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
    // From the shown frame, not the state, so they glide with the clock.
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
    // In the insulator n·p = n_i² would give 0²/0, so both come from the neutrality. Under light the lens shows more than
    // these equilibrium densities.
    { quantity: s.lightOn ? 'n0' : 'n', formula: s.eq.n >= s.eq.p ? majorityFormula('n', s.eq, s.mat.ni) : 'nMin', value: s.eq.n },
    { quantity: s.lightOn ? 'p0' : 'p', formula: s.eq.n >= s.eq.p && s.eq.n > 0 ? 'pMin' : majorityFormula('p', s.eq, s.mat.ni), value: s.eq.p },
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
      if (Number.isNaN(freezeEnd) && det.case !== 'freezeout' && det.case !== 'intrinsic') freezeEnd = T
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
      { q: 'n', v: shownDensity(f, 'n', u) },
      { q: 'p', v: shownDensity(f, 'p', u) },
      { q: 'E', v: frameAt(f, 'E', u) },
    ]
    if (lens === 'bands') out.push(fermiDistance(f, u))
    if (lens === 'densities' && s.lightOn) {
      // j_n = q·D_n·dn/dx from the shown frame, between the neighbours of the nearest grid point.
      const N = f.u.length - 1
      const i = Math.round(u * N)
      const [a, b] = [Math.max(0, i - 1), Math.min(N, i + 1)]
      out.push({ q: 'j_n,diff', v: (s.q * f.scalars.Dn * (f.n[b] - f.n[a])) / ((f.u[b] - f.u[a]) * s.params.length) })
    }
    return out
  },
  chart: (key, s, p, c) => crystalChart(key, s, P(p), c),
  mapPairs: [
    // p. 49–50
    ['T', 'ND'],
    ['T', 'NA'],
    ['ND', 'NA'],
    // p. 60, 72
    ['U', 'length'],
    // p. 83–89
    ['light', 'hnu'],
    ['light', 'ND'],
    ['light', 'NA'],
    ['light', 'tau0'],
  ],
  mapDefault: ['T', 'ND'],
}

function crystalChart(key: string, s: CrystalState, prm: CrystalParams, c: Constants): ChartSpec {
  const name = m.charts[key]
  // Every curve is 0 in the insulator: fixed axes instead of made-up powers of ten, the point at the lower edge.
  const insulator = prm.material === 'SiO2'
  // Only the majorities show freeze-out, exhaustion and intrinsic conduction, and they carry most of the current.
  const major = prm.NA > prm.ND ? 'p' : 'n'
  switch (key) {
    case 'densityT':
    case 'sigmaT': {
      const xs: number[] = []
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
      // Curves and point hold in equilibrium, without the excess of the light.
      const note = s.lightOn ? m.withoutLight : undefined
      const dark = note ? ` (${note})` : ''
      if (key === 'densityT') {
        return {
          x: { label: m.axis.temperatureInv, ticks },
          // Each shadow shows its own majorities, so the axis stands for n and p.
          y: { label: m.axis.majorities, log: true, min: 1e6, max: insulator ? 1e20 : undefined },
          series: [
            { x: xs, y: ys, color: major === 'n' ? 'el' : 'ho', width: 2, label: major },
            { x: xs, y: ni, color: 'ring', dashed: true, label: 'n_i' },
          ],
          point: { x: 1000 / prm.T, y: here[major] },
          note,
          description: m.chartDescription(name, `T = ${formatQuantity(prm.T, 'T')}, ${major} = ${formatQuantity(here[major], major)}, n_i = ${formatQuantity(here.ni, 'ni')}${dark}`),
        }
      }
      return {
        x: { label: m.axis.temperatureInv, ticks },
        y: { label: `${m.axis.conductivity} σ in S/cm`, log: true, min: 1e-12, max: insulator ? 1e4 : undefined },
        series: [{ x: xs, y: sg, color: 'fg', width: 2 }],
        point: { x: 1000 / prm.T, y: here.sigma },
        note,
        description: m.chartDescription(name, `σ = ${formatQuantity(here.sigma, 'sigma')}${dark}`),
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
        point: { x: E, y: insulator ? 1e3 : driftVelocity(c, prm.material, major, major === 'n' ? mun : mup, E) },
        description: m.chartDescription(name, `E = ${formatQuantity(s.E, 'E')}, v_${major} = ${formatNumber(major === 'n' ? s.vn : s.vp)} cm/s`),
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
      const values = [`μ_n = ${formatNumber(s.mun)}`, `μ_p = ${formatNumber(s.mup)}`]
      if (major === 'p') values.reverse()
      return {
        x: { label: `${m.axis.doping} N in cm⁻³`, log: true },
        y: { label: `${m.axis.mobility} μ in cm²/(V·s)`, log: true, ...(insulator && { min: 1, max: 1e4 }) },
        series: [
          { x: xs, y: un, color: 'el', width: 2, label: 'μ_n' },
          { x: xs, y: up, color: 'ho', width: 2, label: 'μ_p' },
        ],
        point: { x: N, y: insulator ? 1 : mobility(c, prm.material, major, N, prm.T) },
        note: m.atT(formatQuantity(prm.T, 'T')),
        description: m.chartDescription(name, `N = ${formatQuantity(prm.ND + prm.NA, 'NA')}, ${values.join(', ')} cm²/(V·s)`),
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
