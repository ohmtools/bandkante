import { within } from '@/lib/limits'
import { m } from '@/i18n'
import type { ChartSpec } from '@/lib/chart'
import { cv, type Constants } from '@/lib/constants'
import { diffusionAtFrequency } from '@/lib/physics/devices'
import { drawBar } from '@/lib/draw/device'
import { drawBands, drawDensities, drawField } from '@/lib/draw/lens'
import { fermiDistance, frameAt, shownDensity, xToU, type Frame } from '@/lib/frame'
import { formatQuantity, formatTrim } from '@/lib/format'
import { junctionPlan } from '@/lib/plans'
import { effectiveLength } from '@/lib/physics/semiconductor'
import { junctionU } from '@/lib/sims/common'
import { detectJunction, evaluateJunction, glowStrength, JUNCTION_INITIAL, type JunctionParams, type JunctionState } from '@/lib/sims/junction'
import { junctionFrame, JUNCTION_AT } from '@/lib/view'
import { FIELD_ROWS, FIELD_SCALE, lensAxes } from '@/sims/axes'
import type { Params, SimUI } from '@/sims/types'

const P = (p: Params) => p as unknown as JunctionParams

export function voltageTicks(map: { toS: (U: number) => number }, values: number[]) {
  return values.map((v) => ({ v: map.toS(v), text: formatTrim(v) }))
}

function axisU(c: Constants, material: string) {
  const map = junctionU(cv(c, 'Wg', material as 'Si'))
  const top = map.max
  const ticks = voltageTicks(map, [-16, -4, -1, 0, Math.round(top * 0.5 * 10) / 10, top])
  return { map, ticks }
}

function jAt(prm: JunctionParams, c: Constants, U: number) {
  return evaluateJunction({ ...prm, U }, c, { quick: true })
}

// U_BR as a magnitude. It depends on the junction temperature, which rises with the reverse current: the heating at U_BR
// itself counts. If the steps oscillate, thermal runaway comes first: the larger voltage, where it has happened.
function breakdownVoltage(s: JunctionState, prm: JunctionParams, c: Constants): number {
  let U = s.br.U
  let last = U
  for (let i = 0; i < 12; i++) {
    last = U
    U = jAt(prm, c, -last).br.U
    if (Math.abs(U - last) < 1e-6 * last) return U
  }
  return Math.max(U, last)
}

export const junctionUI: SimUI<JunctionState> = {
  sim: 'junction',
  initial: JUNCTION_INITIAL as unknown as Params,
  evaluate: (p, c, opts) => evaluateJunction(P(p), c, opts),
  detect: detectJunction,
  frame: junctionFrame,
  plan: junctionPlan,
  tauMain: (s) => (s.params.metal ? 0 : s.tauMain),
  values: (s, c) => {
    const prm = s.params
    return {
      T: prm.T,
      NA: prm.NA,
      ND: prm.ND,
      tau0: prm.tau0,
      UT: s.mat.UT,
      kT: s.mat.UT,
      ni: s.mat.ni,
      NLT: s.mat.NL,
      NVT: s.mat.NV,
      UD: s.UD,
      Uj: s.Uj,
      barrier: s.barrier,
      w: s.w,
      wn: s.wn,
      wp: s.wp,
      Emax: s.Emax,
      Cs: s.Cs,
      CD: s.CD,
      gd: s.gd,
      rd: s.rd,
      js: s.js,
      j: s.j.total,
      Dp: s.n.D,
      Dn: s.p.D,
      Lp: s.n.L,
      Ln: s.p.L,
      taup: s.n.tau,
      taun: s.p.tau,
      pn0: s.n.minor0,
      np0: s.p.minor0,
      pp0: s.p.major0,
      nn0: s.n.major0,
      jRLZ: s.j.rlz,
      jBR: s.j.breakdown,
      jT: s.j.tunnel,
      jph: s.j.photo,
      jpS: s.j.diffN,
      pEdge: s.n.excess,
      nEdge: s.p.excess,
      LpEff: effectiveLength(s.n.wDiff, s.n.L),
      LnEff: effectiveLength(s.p.wDiff, s.p.L),
      Nside: prm.ND,
      Neff: s.Neff,
      UBR: s.br.U,
      lambda: s.lambda,
      Wg: s.mat.Wg,
      Tj: s.Tj,
      q: cv(c, 'q'),
    }
  },
  lenses: ['bands', 'field', 'densities'],
  charts: ['iv', 'caps', 'invC2', 'freq'],
  head: [
    { kind: 'slider', key: 'NA', label: () => m.pRegion, swatch: () => 'p' },
    { kind: 'lamp' },
    { kind: 'slider', key: 'ND', label: () => m.nRegion, swatch: () => 'n' },
  ],
  tiles: [{ kind: 'material' }, { kind: 'lifetime' }],
  handles: [
    { key: 'Wp', zone: 0, side: 'left', label: () => m.quantityNames.Wp, hidden: (p) => !!p.metal },
    { key: 'Wn', zone: 2, side: 'right', label: () => m.quantityNames.Wn },
  ],
  sources: [{ key: 'U', at: 'center', label: () => m.voltage }],
  badges: [{ scalar: 'j', quantity: 'j', formula: (p) => (p.metal ? 'jS' : 'j'), at: 'right', prefix: 'j' }],
  lensHint: (_s, lens) => (lens === 'bands' || lens === 'field' || lens === 'densities' ? m.rlzStretched : null),
  newDevice: (a, b) => ['material', 'NA', 'ND', 'Wp', 'Wn', 'metal'].some((k) => a[k] !== b[k]),
  drawDevice: (d, s) => {
    const prm = s.params
    const f = d.frame
    const len = prm.Wp + prm.Wn
    const half = s.coneHalf * len
    const lampU = xToU(f.zones, prm.lamp * len)
    const u0 = xToU(f.zones, prm.lamp * len - half)
    const u1 = xToU(f.zones, prm.lamp * len + half)
    const direct = prm.material === 'GaAs' || prm.material === 'GaN'
    // The glow glides with the current of the frame; in a crossfade the new device counts at once, or GaN would flash with
    // the current of GaAs.
    const glow = d.fade < 1 ? glowStrength(s) : f.scalars.glow
    const glowColor = prm.material === 'GaN' ? d.pal.fermi : prm.material === 'GaAs' ? d.pal.red : d.pal.warn
    drawBar(d.ctx, d.pal, {
      W: d.W,
      H: d.H,
      frame: f,
      dots: d.dots,
      flashes: d.flashes,
      ions: (z, u) => (z.kind === 'p' ? 'A' : z.kind === 'n' ? 'D' : z.kind === 'rlz' ? (u < JUNCTION_AT ? 'A' : 'D') : null),
      light: prm.light > 0 ? { u: lampU, half: Math.max(0.02, (u1 - u0) / 2), u0: Math.min(u0, lampU - 0.01), u1: Math.max(u1, lampU + 0.01), strength: s.lightOn ? prm.light : prm.light * 0.3 } : undefined,
      glow: glow > 0 ? { u: JUNCTION_AT, color: glowColor, strength: glow, heat: !direct } : undefined,
      readhead: d.readhead,
      fade: d.fade,
    })
  },
  drawLens: (l, s) => {
    const f = l.frame
    const z = f.zones
    const edges = [z[1].u0, z[1].u1]
    const base = { W: l.W, H: l.H, frame: f, shadows: l.shadows, edges, readhead: l.readhead, axes: lensAxes({ y: m.axis.energyLeft }) }
    if (l.lens === 'bands') drawBands(l.ctx, l.pal, { ...base, dots: l.dots })
    else if (l.lens === 'field') drawField(l.ctx, l.pal, { ...base, axes: lensAxes({ rows: FIELD_ROWS() }), rowScale: FIELD_SCALE, labels: { rho: 'ϱ', E: 'E', phi: 'φ' } })
    else {
      const prm = s.params
      const lengths = [
        ...(prm.metal ? [] : [{ u: z[0].u1, len: Math.min(1, f.scalars.Ln) * (z[0].u1 - z[0].u0), label: 'L_n', dir: -1 as const }]),
        { u: z[2].u0, len: Math.min(1, f.scalars.Lp) * (z[2].u1 - z[2].u0), label: 'L_p', dir: 1 as const },
      ]
      drawDensities(l.ctx, l.pal, { ...base, axes: lensAxes({ y: m.axis.densities }), ni: Math.exp(f.scalars.lnNi), lengths, min: 0 })
    }
  },
  stored: {
    needed: (from, to) => {
      const a = from.params
      const b = to.params
      if (b.metal || a.metal || ['material', 'NA', 'ND', 'Wp', 'Wn'].some((k) => a[k as keyof typeof a] !== b[k as keyof typeof b])) return false
      const light = from.lightOn !== to.lightOn || (to.lightOn && (a.light !== b.light || a.lamp !== b.lamp))
      return a.U !== b.U || light
    },
    regions: (to) => {
      const fz = junctionFrame(to).zones
      return [
        { key: 'n', u0: fz[2].u0, u1: 1, zone: 2, major0: to.n.major0, minor0: to.n.minor0, minorField: 'p' as const },
        { key: 'p', u0: fz[0].u1, u1: 0, zone: 0, reversed: true, major0: to.p.major0, minor0: to.p.minor0, minorField: 'n' as const },
      ]
    },
  },
  rows: (s) => [
    { quantity: 'UD', formula: s.params.metal ? 'UDs' : 'UD', value: s.UD },
    { quantity: 'barrier', formula: 'barrier', value: s.barrier },
    { quantity: 'Emax', formula: s.reach ? 'EmaxReach' : 'Emax', value: s.Emax },
  ],
  marks: (s, c, key) => {
    if (key !== 'U') return []
    const prm = s.params
    const out: { key: string; at: number; label: string }[] = []
    const UBR = breakdownVoltage(s, prm, c)
    if (UBR <= 16) out.push({ key: 'breakdown', at: -UBR, label: m.marks.breakdown })
    if (prm.metal) return out
    const top = junctionU(s.mat.Wg).max
    let idealAt = NaN
    let strongAt = NaN
    let before = 'equilibrium'
    for (let i = 1; i <= 60; i++) {
      const U = (top * i) / 60
      // Where the case really changes; an ideal one right after equilibrium starts nothing.
      const now = detectJunction(jAt(prm, c, U), c).case
      if (Number.isNaN(idealAt) && now === 'ideal' && before !== 'equilibrium' && before !== 'ideal') idealAt = U
      if (Number.isNaN(strongAt) && now === 'strong') strongAt = U
      before = now
    }
    if (Number.isFinite(idealAt)) out.push({ key: 'ideal', at: idealAt, label: m.marks.ideal })
    if (Number.isFinite(strongAt)) out.push({ key: 'strong', at: strongAt, label: m.marks.strong })
    return out
  },
  drag: { key: 'lamp', zone: () => [0, 1] },
  badgeAt: (f) => ({ u: (f.zones[1].u0 + f.zones[1].u1) / 2, bottom: false }),
  readout: (s, f, at, lens) => {
    const N = f.u.length - 1
    // The metal has no bands and no n and p like the semiconductor, and values between the last grid point in it and the
    // first behind it would mix both.
    const edge = s.params.metal ? f.zones[0].u1 : 0
    if (at < edge) return [{ q: 'E', v: frameAt(f, 'E', 0) }, ...(lens === 'field' ? [{ q: 'ϱ', v: frameAt(f, 'rho', 0) }] : [])]
    const u = Math.max(at, Math.ceil(edge * N) / N)
    const out: { q: string; v: number }[] = [
      { q: 'n', v: shownDensity(f, 'n', u) },
      { q: 'p', v: shownDensity(f, 'p', u) },
      { q: 'E', v: frameAt(f, 'E', u) },
    ]
    if (lens === 'bands') out.push(fermiDistance(f, u))
    if (lens === 'field') out.push({ q: 'ϱ', v: frameAt(f, 'rho', u) })
    return out
  },
  chart: (key, s, p, c, opts) => junctionChart(key, s, P(p), c, opts.log),
  mapPairs: [
    // p. 143–149, 174
    ['U', 'ND'],
    ['U', 'NA'],
    // p. 133–135, 142
    ['U', 'T'],
    // p. 140, 179
    ['U', 'light'],
    // p. 138–139
    ['U', 'tau0'],
    ['ND', 'NA'],
    // The junction vanishes once n_i reaches the weaker doping.
    ['T', 'ND'],
    ['light', 'hnu'],
  ],
  mapDefault: ['U', 'ND'],
}

function junctionChart(key: string, s: JunctionState, prm: JunctionParams, c: Constants, log: boolean): ChartSpec {
  const { map, ticks } = axisU(c, prm.material)
  const name = m.charts[key]
  switch (key) {
    case 'iv': {
      const xs: number[] = []
      const ys: number[] = []
      // With the operating point and the bend at U_BR, or the point would lie beside the curve.
      const UBR = breakdownVoltage(s, prm, c)
      const at = Array.from({ length: 121 }, (_, i) => -1 + (2 * i) / 120)
      at.push(map.toS(prm.U), ...[0.999, 1, 1.001, 1.01].map((k) => map.toS(-UBR * k)))
      at.sort((a, b) => a - b)
      for (const sPos of at) {
        const U = map.toU(sPos)
        const st = jAt(prm, c, U)
        xs.push(sPos)
        ys.push(!within('junction', { ...prm, U }, st, c) ? NaN : log ? Math.abs(st.j.total) : st.j.total)
      }
      const here = { x: map.toS(prm.U), y: log ? Math.abs(s.j.total) : s.j.total }
      return {
        x: { label: `${m.axis.voltage} U in V`, ticks, min: -1, max: 1, map },
        y: { label: `${m.axis.currentDensity} ${log ? '|j|' : 'j'} in A/cm²`, log },
        series: [{ x: xs, y: ys, color: 'fg', width: 2 }],
        point: here,
        scaleToggle: true,
        note:
          prm.U < -s.br.U * 0.9
            ? `${m.quantityNames.UBR}: ${formatQuantity(s.br.U, 'UBR')}`
            : Math.abs(prm.U) > 0.08 && Math.abs(s.j.total) > 0
              ? m.comparedTo(`r′_d = ${formatQuantity(s.rd, 'rd')}`, formatQuantity(Math.abs(prm.U / s.j.total), 'rd'))
              : undefined,
        description: m.chartDescription(name, `U = ${formatQuantity(prm.U, 'U')}, j = ${formatQuantity(s.j.total, 'j')}`),
      }
    }
    case 'caps': {
      const xs: number[] = []
      const cs: number[] = []
      const cd: number[] = []
      for (let i = 0; i <= 80; i++) {
        const sPos = -1 + (2 * i) / 80
        const U = map.toU(sPos)
        const st = evaluateJunction({ ...prm, U }, c, { quick: true })
        const ok = within('junction', { ...prm, U }, st, c)
        xs.push(sPos)
        cs.push(ok ? st.Cs : NaN)
        cd.push(ok ? st.CD : NaN)
      }
      return {
        x: { label: `${m.axis.voltage} U in V`, ticks, min: -1, max: 1, map },
        y: { label: `${m.axis.capacitance} C′ in F/cm²`, log: true, min: 1e-15 },
        series: [
          { x: xs, y: cs, color: 'field', width: 2, label: "C'_s" },
          { x: xs, y: cd, color: 'fermi', width: 2, label: "C'_D" },
        ],
        point: { x: map.toS(prm.U), y: s.Cs },
        description: m.chartDescription(name, `C′_s = ${formatQuantity(s.Cs, 'Cs')}, C′_D = ${formatQuantity(s.CD, 'CD')}`),
      }
    }
    case 'invC2': {
      const xs: number[] = []
      const ys: number[] = []
      const add = (U: number) => {
        const st = evaluateJunction({ ...prm, U }, c, { quick: true })
        xs.push(U)
        ys.push(within('junction', { ...prm, U }, st, c) ? 1 / (st.Cs * st.Cs) : NaN)
      }
      const end = s.UD * 0.95
      for (let i = 0; i <= 60; i++) add(-16 + ((end + 16) * i) / 60)
      const ext = { x: [end, s.UD], y: [ys[60], 0] }
      // U can exceed U_D by the drop across the series resistance: the curve reaches up to the point.
      if (prm.U > end) for (let i = 1; i <= 12; i++) add(end + ((prm.U - end) * i) / 12)
      return {
        x: { label: `${m.axis.voltage} U in V` },
        y: { label: `${m.axis.inverseCapacitance} 1/C′_s² in cm⁴/F²` },
        series: [
          { x: xs, y: ys, color: 'field', width: 2 },
          { x: ext.x, y: ext.y, color: 'ring', dashed: true },
        ],
        point: { x: prm.U, y: 1 / (s.Cs * s.Cs) },
        guides: [{ x: s.UD, text: `U_D = ${formatQuantity(s.UD, 'UD')}` }],
        description: m.chartDescription(name, `U_D = ${formatQuantity(s.UD, 'UD')}`),
      }
    }
    default: {
      const xs: number[] = []
      const g: number[] = []
      const cd: number[] = []
      const tau = s.tauD
      for (let i = 0; i <= 80; i++) {
        const f = 10 ** (1 + (9 * i) / 80)
        const r = diffusionAtFrequency(s.gd, Math.max(s.CD, 1e-30), tau, f)
        xs.push(f)
        g.push(r.gd)
        cd.push(r.CD)
      }
      const fc = 1 / (2 * Math.PI * tau)
      return {
        x: { label: `${m.axis.frequency} f in Hz`, log: true },
        y: { label: m.axis.relativeToDc, log: true },
        series: [
          { x: xs, y: g.map((v) => v / s.gd), color: 'fg', width: 2, label: "g'_d" },
          { x: xs, y: cd.map((v) => v / Math.max(s.CD, 1e-30)), color: 'fermi', width: 2, label: "C'_D" },
        ],
        guides: [{ x: fc, text: `1/(2πτ) = ${formatQuantity(fc, 'fT')}`, bottom: true }],
        description: m.chartDescription(name, `g′_d = ${formatQuantity(s.gd, 'gd')}, C′_D = ${formatQuantity(s.CD, 'CD')}, τ = ${formatQuantity(tau, 'tau')}`),
      }
    }
  }
}

export function lampU(f: Frame, prm: JunctionParams): number {
  return xToU(f.zones, prm.lamp * (prm.Wp + prm.Wn))
}
