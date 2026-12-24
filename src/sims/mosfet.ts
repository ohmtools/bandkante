import { within } from '@/lib/limits'
import { m } from '@/i18n'
import type { ChartSpec } from '@/lib/chart'
import { cv, type Constants } from '@/lib/constants'
import { drawMos } from '@/lib/draw/device'
import { drawAlong, drawCross } from '@/lib/draw/lens'
import { formatNumber, formatQuantity, formatTrim } from '@/lib/format'
import { drainCurrentKey, mosfetFormulas } from '@/lib/formulas'
import { frameAt, type Frame } from '@/lib/frame'
import { mosfetPlan } from '@/lib/plans'
import { MOS_UDS, MOS_UGS } from '@/lib/sims/common'
import {
  capacitanceCurve,
  detectMosfet,
  evaluateMosfet,
  MOSFET_INITIAL,
  WIDTH,
  type MosfetParams,
  type MosfetState,
  type Operating,
} from '@/lib/sims/mosfet'
import { mosfetFrame, WELL } from '@/lib/view'
import { voltageTicks } from '@/sims/junction'
import { lensAxes } from '@/sims/axes'
import type { Params, SimUI } from '@/sims/types'

const P = (p: Params) => p as unknown as MosfetParams
// From the shown frame, so that voltages and temperature glide with the clock.
const shownState = (s: MosfetState, f: Frame) => s.at(f.scalars as Operating)

export const mosfetUI: SimUI<MosfetState> = {
  sim: 'mosfet',
  initial: MOSFET_INITIAL as unknown as Params,
  evaluate: (p, c, opts) => evaluateMosfet(P(p), c, opts),
  detect: detectMosfet,
  frame: mosfetFrame,
  plan: mosfetPlan,
  tauMain: (s) => s.tauMain,
  values: (s, c) => {
    const prm = s.params
    const sg = s.sign
    return {
      T: prm.T,
      NA: prm.NA,
      NK: prm.NK,
      dox: prm.dox,
      L: prm.L,
      UGS: sg * prm.UGS,
      UDS: sg * prm.UDS,
      UBS: sg * prm.UBS,
      UT: s.mat.UT,
      ni: s.mat.ni,
      Cox: s.Cox,
      CoxTotal: s.CoxTotal,
      phib: s.phib,
      phib300: s.phib300,
      gammaBody: s.gamma,
      Ut0: sg * s.Ut0,
      Uth: sg * s.Uth,
      a: s.a,
      aRev: s.a,
      m: s.m,
      S: s.S,
      K: s.K,
      muCh: s.muCh,
      lambdaM: s.lambda,
      sigmaD: s.sigma,
      UDSsat: sg * s.UDSsat,
      ID: s.sign * s.ID,
      gm: s.gm,
      Eox: s.Eox,
      Uox: sg * s.Eox * prm.dox,
      jG: s.jG,
      W: WIDTH,
      Ich: sg * s.Ich,
      IBD: sg * s.IBD,
      q: cv(c, 'q'),
    }
  },
  lenses: ['cross', 'along'],
  charts: ['output', 'transfer', 'cv', 'gateCaps'],
  linearCharts: ['output'],
  head: [
    { kind: 'slider', key: 'NA', label: () => m.substrate, swatch: (p) => (p.type === 'pfet' ? 'n' : 'p') },
    { kind: 'gate' },
    { kind: 'slider', key: 'dox', label: () => m.oxideThickness },
  ],
  tiles: [
    { kind: 'toggle', key: 'type', label: () => m.type, text: (v) => (v === 'nfet' ? 'nFET' : 'pFET') },
    { kind: 'channel' },
  ],
  handles: [{ key: 'L', zone: 2, side: 'left', label: () => m.quantityNames.L }],
  sources: [
    { key: 'UBS', at: 'left', label: () => m.srcBS },
    { key: 'UDS', at: 'right', label: () => m.srcDS },
  ],
  badges: [{ scalar: 'ID', quantity: 'ID', formula: (p) => drainCurrentKey(p.type === 'pfet', (p.UDS as number) < 0), at: 'right', prefix: 'I_D' }],
  lensHint: () => m.notToScale,
  newDevice: (a, b) => ['type', 'NA', 'NK', 'dox', 'L'].some((k) => a[k] !== b[k]),
  drawDevice: (d, s) => {
    const prm = s.params
    const H = d.H
    const qRef = s.Cox * 1.5
    // From the shown frame, not the state, so the channel glides with the clock.
    const fr = d.frame
    const now = shownState(s, fr)
    const UDS = now.params.UDS
    const along = (t: number) => WELL + (1 - 2 * WELL) * t
    const psiAt = (t: number) => now.mat.Wg - now.mat.UT * Math.log(now.mat.NV / prm.NA) - frameAt(fr, 'WL', along(t))
    const wd = (psi: number) => Math.sqrt(Math.max(psi, 0) / 1.5)
    drawMos(d.ctx, d.pal, {
      W: d.W,
      H,
      dots: d.dots,
      flashes: d.flashes,
      nfet: prm.type === 'nfet',
      oxide: 4 + ((prm.dox - 2e-7) / 18e-7) * 10,
      // ϱ = −Q_K fades linearly; n fades logarithmically and would bring the channel late.
      channel: (t) => Math.min(14, Math.max(0, (-frameAt(fr, 'rho', along(t)) / qRef) * 14)),
      // w_d ~ √ψ_s: no depletion zone under the gate at flat bands and in accumulation, nor the extra width at the drain.
      depS: 0.42 * wd(psiAt(0)),
      depD: 0.42 * wd(psiAt(1)) + (UDS > 0 ? 0.08 * Math.sqrt(UDS) * Math.min(1, wd(psiAt(1))) : 0),
      pinch: UDS > now.UDSsat && now.a > 0 ? 1 - now.dL / prm.L : null,
      cut: prm.cut,
      fade: d.fade,
      labels: { source: m.source, gate: m.gate, drain: m.drain, substrate: prm.type === 'nfet' ? m.pSubstrate : m.nSubstrate },
    })
  },
  drawLens: (l, s) => {
    const prm = s.params
    // The cross section follows the shown frame too; the cut itself is a parameter and counts at once.
    const cross = l.lens === 'cross' ? shownState(s, l.frame).cross : null
    if (cross) {
      const cr = mirrorCross(cross, s.sign)
      drawCross(l.ctx, l.pal, {
        W: l.W,
        H: l.H,
        y: cr.y,
        WL: cr.WL,
        WV: cr.WV,
        WFn: cr.WFn,
        WFgate: cr.WFgate,
        Uox: cr.Uox,
        n: cr.n,
        p: cr.p,
        rho: cr.rho,
        shadows: l.shadows.flatMap((sh) => {
          const o = sh.state as typeof s
          const c = o.cross ? mirrorCross(o.cross, o.sign) : null
          return c ? [{ y: c.y, WL: c.WL, WV: c.WV, color: sh.color }] : []
        }),
        labels: { gate: m.gate, oxide: m.oxide, substrate: `${m.substrate} · ${m.surface[cr.state]}` },
        axes: lensAxes({ x: m.axis.depth, y: m.axis.energySubstrate, y2: m.axis.densitiesLog }),
      })
    } else {
      // In this frame φ holds U and ϱ holds −Q_K.
      const N = Math.max(2, s.Ux.length)
      const sample = (field: 'phi' | 'rho' | 'WL', k = 1) => Float64Array.from({ length: N }, (_, i) => k * frameAt(l.frame, field, WELL + ((1 - 2 * WELL) * i) / (N - 1)))
      const sg = s.sign
      const flip = (a: Float64Array, k: number) => (k === 1 ? a : a.map((v) => k * v))
      drawAlong(l.ctx, l.pal, {
        W: l.W,
        H: l.H,
        frame: l.frame,
        shadows: [],
        edges: [WELL, 1 - WELL],
        readhead: WELL + (1 - 2 * WELL) * prm.cut,
        U: sample('phi', sg),
        Q: sample('rho', -1),
        carrier: sg > 0 ? 'e' : 'h',
        Qmin: s.Cox * s.mat.UT,
        WLs: s.profiles ? sample('WL', sg) : flip(s.Ux, sg),
        ch0: WELL,
        ch1: 1 - WELL,
        shadowLines: l.shadows.map((sh) => {
          const o = sh.state as typeof s
          return { U: flip(o.Ux, o.sign), Q: o.Qx, WLs: flip(o.profiles?.WL ?? o.Ux, o.sign), color: sh.color }
        }),
        labels: { U: 'U', Q: 'Q_K', W: sg > 0 ? 'W_L' : 'W_V' },
        axes: lensAxes({ x: m.axis.positionChannel, rows: [m.axis.channelVoltage, m.axis.channelCharge, sg > 0 ? m.axis.channelBand : m.axis.channelBandV] }),
      })
    }
  },
  rows: (s) => {
    const f = mosfetFormulas(s)
    return [
      { quantity: 'Uth', formula: f.Uth, value: s.sign * s.Uth },
      { quantity: 'UDSsat', formula: f.UDSsat, value: s.sign * s.UDSsat },
      { quantity: 'gm', formula: f.gm, value: s.gm },
      { quantity: 'jG', formula: 'jG', value: s.jG },
    ]
  },
  marks: (s, c, key) => {
    void c
    // Where the channel opens (a = 0): forward U_th, swapped the threshold seen from the drain.
    if (key === 'UGS') return [{ key: 'threshold', at: s.params.UGS - s.a, label: m.marks.threshold }]
    const pinch = pinchOff(s, s.params.UGS)
    if (key === 'UDS' && pinch > 0) return [{ key: 'pinch', at: pinch, label: m.marks.pinch }]
    return []
  },
  drag: { key: 'cut', zone: () => [WELL, 1 - WELL] },
  badgeAt: () => ({ u: 0.16, bottom: true }),
  readout: (s, f) => {
    const cross = shownState(s, f).cross
    const cr = cross ? mirrorCross(cross, s.sign) : null
    if (!cr) return []
    return [
      { q: 'ψ_s', v: cr.psis },
      { q: 'n', v: cr.n[0] },
      { q: 'p', v: cr.p[0] },
    ]
  },
  chart: (key, s, p, c, opts) => mosfetChart(key, s, P(p), c, opts.log),
  mapPairs: [
    // p. 266–269, 299–300
    ['UGS', 'UDS'],
    // p. 260, 280–283, 301–303, 321
    ['UGS', 'UBS'],
    ['UGS', 'NA'],
    ['UGS', 'dox'],
    ['UGS', 'NK'],
    ['UGS', 'T'],
    ['NA', 'NK'],
  ],
  mapDefault: ['UGS', 'UDS'],
}

// U_DS where the channel pinches off at U_GS, 0: nowhere. U_th falls with U_DS (DIBL), so
// U_DS = U_GS − U_th(0) + σ·U_DS.
function pinchOff(s: MosfetState, UGS: number): number {
  if (s.sigma >= 1) return 0
  // Swapped, U_th already is the threshold at U_DS = 0.
  const Uth0 = s.Uth + s.sigma * Math.max(s.params.UDS, 0)
  return Math.max(0, UGS - Uth0) / (1 - s.sigma)
}

function mirrorCross(cr: NonNullable<MosfetState['cross']>, sign: number): NonNullable<MosfetState['cross']> {
  if (sign > 0) return cr
  const neg = (a: Float64Array) => a.map((v) => -v)
  return { ...cr, psis: -cr.psis, VCB: -cr.VCB, WL: neg(cr.WV), WV: neg(cr.WL), WFn: -cr.WFn, WFgate: -cr.WFgate, Uox: -cr.Uox, n: cr.p, p: cr.n, rho: neg(cr.rho), psi: neg(cr.psi) }
}

function mosfetChart(key: string, s: MosfetState, prm: MosfetParams, c: Constants, log: boolean): ChartSpec {
  const name = m.charts[key]
  const sg = s.sign
  switch (key) {
    case 'output': {
      const series: ChartSpec['series'] = []
      const ugs = [-0.4, -0.2, 0, 0.2, 0.4].map((d) => prm.UGS + d)
      const satX: number[] = []
      const satY: number[] = []
      let lo = 0
      let hi = 0
      let least = Infinity
      // no 0 on a logarithmic axis: at U_DS = 0 the curve leaves the chart
      const show = (v: number) => (log ? Math.abs(v) || Number.MIN_VALUE : v)
      // Finer around the zero crossing; with the operating point, so that it lies on the curve.
      const udss = Array.from({ length: 61 }, (_, i) => -1 + (6 * i) / 60)
      for (let i = -17; i <= 17; i++) udss.push(i * 0.02)
      udss.push(prm.UDS)
      udss.sort((a, b) => a - b)
      for (const UGS of ugs) {
        const xs: number[] = []
        const ys: number[] = []
        for (const UDS of udss) {
          const st = evaluateMosfet({ ...prm, UGS, UDS }, c, { quick: true })
          xs.push(UDS)
          if (!within('mosfet', { ...prm, UGS, UDS }, st, c)) {
            ys.push(NaN)
            continue
          }
          ys.push(show(st.ID))
          lo = Math.min(lo, st.ID)
          hi = Math.max(hi, st.ID)
          if (UDS !== 0 && st.ID !== 0) least = Math.min(least, Math.abs(st.ID))
        }
        series.push({ x: xs, y: ys, color: UGS === prm.UGS ? 'fg' : 'ring', width: UGS === prm.UGS ? 2 : 1 })
      }
      // Denser than the characteristics: with a short channel too few of five points lie within the limits.
      for (let i = 0; i <= 40; i++) {
        const UGS = prm.UGS - 0.4 + (0.8 * i) / 40
        const sat = { ...prm, UGS, UDS: pinchOff(s, UGS) }
        if (sat.UDS <= 0) continue
        const st = evaluateMosfet(sat, c, { quick: true })
        satX.push(sat.UDS)
        satY.push(within('mosfet', sat, st, c) ? show(st.ID) : NaN)
      }
      series.push({ x: satX, y: satY, color: 'fermi', dashed: true, label: 'U_DSsat' })
      return {
        x: { label: `${m.axis.voltage} ${sg > 0 ? 'U_DS' : '−U_DS'} in V`, min: -1, max: 5 },
        // The substrate diode may leave the picture, or it would flatten the curves.
        y: log
          ? { label: `${m.axis.drainCurrent} |I_D| in A/µm`, log: true, min: Number.isFinite(least) ? least : undefined }
          : { label: `${m.axis.drainCurrent} ${sg > 0 ? 'I_D' : '−I_D'} in A/µm`, min: Math.max(lo * 1.1, -1.5 * hi), max: hi * 1.1 },
        series,
        point: { x: prm.UDS, y: log ? Math.abs(s.ID) : s.ID },
        scaleToggle: true,
        description: m.chartDescription(name, `U_DS = ${formatQuantity(sg * prm.UDS, 'UDS')}, I_D = ${formatQuantity(sg * s.ID, 'ID')}`),
      }
    }
    case 'transfer': {
      const xs: number[] = []
      const ys: number[] = []
      const gm: number[] = []
      // no 0 on a logarithmic axis: at U_DS = 0 there is no curve
      const show = (v: number) => (log ? Math.abs(v) || NaN : v)
      for (let i = 0; i <= 90; i++) {
        const UGS = -3 + (6 * i) / 90
        const st = evaluateMosfet({ ...prm, UGS }, c, { quick: true })
        const st2 = evaluateMosfet({ ...prm, UGS: UGS + 1e-3 }, c, { quick: true })
        const ok = within('mosfet', { ...prm, UGS }, st, c)
        xs.push(MOS_UGS.toS(UGS))
        ys.push(ok ? show(st.ID) : NaN)
        // From the channel current: the substrate diode does not depend on U_GS.
        gm.push(ok ? (st2.Ich - st.Ich) / 1e-3 : NaN)
      }
      // Both at the channel current, or in cut-off g_m would be compared with the substrate diode.
      const gmb = Math.abs(s.Ich) / s.mat.UT
      return {
        x: { label: `${m.axis.voltage} ${sg > 0 ? 'U_GS' : '−U_GS'} in V`, ticks: voltageTicks(MOS_UGS, [-3, -1, 0, 1, 3]), min: -1, max: 1 },
        y: { label: `${m.axis.drainCurrent} ${log ? '|I_D|' : sg > 0 ? 'I_D' : '−I_D'} in A/µm`, log },
        series: [
          { x: xs, y: ys, color: 'fg', width: 2, label: 'I_D' },
          ...(log ? [] : [{ x: xs, y: gm.map((g) => g * 0.5), color: 'fermi' as const, width: 1.5, dashed: true, label: 'g_m · 0,5 V' }]),
        ],
        point: { x: MOS_UGS.toS(prm.UGS), y: log ? Math.abs(s.ID) : s.ID },
        scaleToggle: true,
        note: m.vsBipolar(formatQuantity(s.gm, 'gm'), formatQuantity(gmb, 'gm')),
        description: m.chartDescription(name, `U_th = ${formatQuantity(sg * s.Uth, 'Uth')}, S = ${formatNumber(s.S * 1000)} mV/dec, g_m = ${formatQuantity(s.gm, 'gm')}`),
      }
    }
    case 'cv': {
      const cvr = capacitanceCurve(prm, c, 320)
      // With the exact operating point: the curve is steep at the threshold.
      const UGB = prm.UGS - prm.UBS
      const at = capacitanceCurve(prm, c, 2, UGB, UGB + 1e-3).points[0]
      const points = [...cvr.points, at].sort((a, b) => a.U - b.U)
      return {
        x: { label: `${m.axis.voltage} ${sg > 0 ? 'U_GB' : '−U_GB'} in V` },
        y: { label: `${m.axis.capacitanceRel} C′/C′_ox`, min: 0, max: 1.1 },
        series: [{ x: points.map((pt) => pt.U), y: points.map((pt) => pt.C / cvr.Cox), color: 'fg', width: 2 }],
        point: { x: UGB, y: at.C / cvr.Cox },
        description: m.chartDescription(name, `C′_ox = ${formatQuantity(s.Cox, 'Cox')}`),
      }
    }
    default: {
      const xs: number[] = []
      const gs: number[] = []
      const gd: number[] = []
      const gb: number[] = []
      for (let i = 0; i <= 72; i++) {
        const UDS = MOS_UDS.min + ((MOS_UDS.max - MOS_UDS.min) * i) / 72
        const st = evaluateMosfet({ ...prm, UDS }, c, { quick: true })
        xs.push(UDS)
        gs.push(st.CGS / st.CoxTotal)
        gd.push(st.CGD / st.CoxTotal)
        gb.push(st.CGB / st.CoxTotal)
      }
      return {
        x: { label: `${m.axis.voltage} ${sg > 0 ? 'U_DS' : '−U_DS'} in V`, ticks: [-1, 0, 1, 2, 3, 4, 5].map((v) => ({ v, text: formatTrim(v) })), min: MOS_UDS.min, max: MOS_UDS.max },
        y: { label: `${m.axis.capacitanceRel} C/C_ox`, min: 0, max: 1.1 },
        series: [
          { x: xs, y: gs, color: 'el', width: 2, label: 'C_GS' },
          { x: xs, y: gd, color: 'ho', width: 2, label: 'C_GD' },
          { x: xs, y: gb, color: 'ring', width: 2, label: 'C_GB' },
        ],
        point: { x: prm.UDS, y: s.CGS / s.CoxTotal },
        note: `C_iss = ${formatQuantity(s.Ciss, 'CoxTotal')}, C_rss = ${formatQuantity(s.Crss, 'CoxTotal')}, C_oss = ${formatQuantity(s.Coss, 'CoxTotal')}`,
        description: m.chartDescription(name, `C_GS = ${formatQuantity(s.CGS, 'CoxTotal')}, C_GD = ${formatQuantity(s.CGD, 'CoxTotal')}`),
      }
    }
  }
}
