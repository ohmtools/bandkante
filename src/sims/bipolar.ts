// Bipolartransistor auf der Werkbank.
import { fmtQ } from '@/components/bench/fields'
import { within } from '@/lib/limits'
import { m } from '@/i18n'
import { cv, type Constants } from '@/lib/constants'
import { drawBar } from '@/lib/draw/device'
import { drawBands, drawCurrents, drawDensities, drawField } from '@/lib/draw/lens'
import { frameAt, type Frame } from '@/lib/frame'
import { formatNumber } from '@/lib/format'
import { bipolarPlan, injection, shownRecombination } from '@/lib/plans'
import { BIPOLAR_UBE, BIPOLAR_UCE } from '@/lib/sims/common'
import { BIPOLAR_INITIAL, detectBipolar, evaluateBipolar, type BipolarParams, type BipolarState } from '@/lib/sims/bipolar'
import { bipolarFrame } from '@/lib/view'
import { voltageTicks } from '@/sims/junction'
import { FIELD_ROWS, FIELD_SCALE, lensAxes } from '@/sims/axes'
import type { ChartSpec, Params, SimUI } from '@/sims/types'

const P = (p: Params) => p as unknown as BipolarParams

/**
 * Anteile ①–④ der Linse „Ströme“ in jedem Betrieb. Es injiziert der Übergang mit der größeren
 * Spannung (normal BE, invers BC, das Bild läuft dann gespiegelt): ① Minoritäten durch die Basis bis
 * zum anderen Übergang, ② Majoritäten der Basis in das injizierende Gebiet, ③ Rekombination in der
 * Basis, ④ der eigene Strom des anderen Übergangs (gesperrt sein Sperrstrom, in Sättigung sein
 * Durchlassstrom). Alle im selben Maß: dem größten Klemmenstrom.
 */
export function currentParts(s: Pick<BipolarState, 'UjBE' | 'UjBC'> & { j: Omit<BipolarState['j'], 'aval' | 'extra' | 'B'> }): { parts: { one: number; two: number; three: number; four: number }; inverse: boolean } {
  const j = s.j
  const { inverse, injected: n1, alpha } = injection(s)
  const p1 = inverse ? j.pC : j.pE
  const own2 = inverse ? j.pE + j.rek : j.pC + j.genBC
  const jRef = Math.max(Math.abs(j.E), Math.abs(j.C), Math.abs(n1) + Math.abs(p1), Math.abs(own2), 1e-30)
  const r = shownRecombination(alpha)
  const inj = Math.min(1, Math.abs(n1) / jRef)
  const three = (r.exaggerated ? r.shown : r.real) * inj
  const two = Math.min(1, Math.abs(p1) / jRef)
  const four = Math.min(1, Math.abs(own2) / jRef)
  return {
    parts: { one: Math.max(0, inj - three), two: r.exaggerated ? Math.max(two, 0.05) : two, three, four: r.exaggerated ? Math.max(four, 0.04) : four },
    inverse,
  }
}

/** Die Ströme des gezeigten Bildes: während eines Vorgangs gleiten sie, wie die Plaketten */
function shownCurrents(f: Frame) {
  const { E, C, nE, nC, pE, pC, rek, genBC, UjBE, UjBC } = f.scalars
  return { UjBE, UjBC, j: { E, C, nE, nC, pE, pC, rek, genBC } }
}

export const bipolarUI: SimUI<BipolarState> = {
  sim: 'bipolar',
  initial: BIPOLAR_INITIAL as unknown as Params,
  evaluate: (p, c, opts) => evaluateBipolar(P(p), c, opts),
  detect: detectBipolar,
  frame: bipolarFrame,
  plan: bipolarPlan,
  tauMain: (s) => s.tauMain,
  values: (s, c) => ({
    T: s.params.T,
    NE: s.params.NE,
    NB: s.params.NB,
    NC: s.params.NC,
    WB: s.params.WB,
    UT: s.mat.UT,
    ni: s.mat.ni,
    wB: s.wB,
    bBE: s.bBE,
    bBC: s.bBC,
    DE: s.DE,
    DB: s.DB,
    LE: s.LE,
    LB: s.LB,
    Ln: s.LB,
    tauBase: s.tauB,
    jE: s.sign * s.j.E,
    jB: s.sign * s.j.B,
    jC: s.sign * s.j.C,
    jnE: s.sign * s.j.nE,
    jnC: s.sign * s.j.nC,
    B: s.B,
    gamma: s.gamma,
    alphaT: s.alphaT,
    AV: s.AV,
    gm: s.gm,
    rBE: s.rBE,
    rCE: s.rCE,
    Uea: s.Uea,
    beta: s.beta,
    fbeta: s.fbeta,
    fT: s.fT,
    q: cv(c, 'q'),
  }),
  lenses: ['bands', 'densities', 'currents', 'field'],
  charts: ['output', 'transfer', 'betaIc', 'betaF'],
  linearCharts: ['output'],
  head: [
    { kind: 'slider', key: 'NE', label: () => m.emitter, swatch: (p) => (p.type === 'pnp' ? 'p' : 'n') },
    { kind: 'slider', key: 'NB', label: () => m.base, swatch: (p) => (p.type === 'pnp' ? 'n' : 'p') },
    { kind: 'slider', key: 'NC', label: () => m.collector, swatch: (p) => (p.type === 'pnp' ? 'p' : 'n') },
  ],
  tiles: [
    { kind: 'toggle', key: 'type', label: () => m.type, text: (v) => v },
    { kind: 'lifetime' },
  ],
  handles: [
    { key: 'WE', edge: 0, side: 'left', label: () => m.quantityNames.WE },
    { key: 'WB', edge: 3, side: 'left', strong: true, label: () => m.quantityNames.WB },
    { key: 'WC', edge: 4, side: 'right', label: () => m.quantityNames.WC },
  ],
  sources: [
    { key: 'UBE', at: 'left', label: () => m.srcBE },
    { key: 'UCE', at: 'right', label: () => m.srcCE },
  ],
  badges: [
    { scalar: 'jE', quantity: 'jE', formula: 'jEsum', at: 'left', prefix: 'j_E' },
    { scalar: 'jB', quantity: 'jB', formula: (_, s) => (currentGain(s) > 10 ? 'jBgain' : 'jBdiff'), at: 'base', prefix: 'j_B' },
    // wo es kein B gibt (Zeile „–“), gilt nur die Knotenregel
    { scalar: 'jC', quantity: 'jC', formula: (_, s) => (Number.isFinite(currentGain(s)) ? 'jCgain' : 'jCdiff'), at: 'right', prefix: 'j_C' },
  ],
  lensHint: (s, lens) => {
    if (lens === 'currents' && currentParts(s).inverse) return m.currentsInverse
    if (lens === 'currents' || lens === 'densities') {
      const r = shownRecombination(injection(s).alpha)
      if (r.exaggerated) return m.sideExaggerated
    }
    return m.rlzStretched
  },
  newDevice: (a, b) => ['type', 'NE', 'NB', 'NC', 'WE', 'WC'].some((k) => a[k] !== b[k]),
  drawDevice: (d, s) => {
    const npn = s.params.type === 'npn'
    const z = d.frame.zones
    const baseDrawn = z[2].u1 - z[2].u0
    const lenU = s.wB > 0 ? d.frame.scalars.L * baseDrawn : 0
    drawBar(d.ctx, d.pal, {
      W: d.W,
      H: d.H,
      frame: d.frame,
      dots: d.dots,
      flashes: d.flashes,
      ions: (zone, u) => {
        const outer: 'A' | 'D' = npn ? 'D' : 'A'
        const inner: 'A' | 'D' = npn ? 'A' : 'D'
        if (zone.kind === 'rlz') {
          // die Kästen der Raumladung wie in der Linse, auch mitten in einem Vorgang
          const b = d.frame.blocks?.find((q) => u < q.u1) ?? d.frame.blocks?.at(-1)
          return (b?.rho ?? 0) > 0 ? 'D' : 'A'
        }
        return zone.kind === (npn ? 'p' : 'n') ? inner : outer
      },
      readhead: d.readhead,
      fade: d.fade,
      arrow: s.wB > 0 ? { u: z[2].u0, len: Math.min(lenU, baseDrawn * 1.25), broken: lenU > baseDrawn * 1.25, label: npn ? 'L_n' : 'L_p' } : undefined,
    })
  },
  drawLens: (l, s) => {
    const z = l.frame.zones
    const edges = [z[1].u0, z[1].u1, z[3].u0, z[3].u1]
    const base = { W: l.W, H: l.H, frame: l.frame, shadows: l.shadows, edges, readhead: l.readhead, axes: lensAxes({ y: m.axis.energyLeft }) }
    if (l.lens === 'bands') drawBands(l.ctx, l.pal, { ...base, dots: l.dots })
    else if (l.lens === 'field') drawField(l.ctx, l.pal, { ...base, axes: lensAxes({ rows: FIELD_ROWS() }), rowScale: FIELD_SCALE, labels: { rho: 'ϱ', E: 'E', phi: 'φ' } })
    else if (l.lens === 'currents') {
      const p = currentParts(shownCurrents(l.frame))
      drawCurrents(l.ctx, l.pal, {
        ...base,
        axes: lensAxes({ y: m.axis.currentWidth }),
        parts: p.parts,
        base: [z[2].u0, z[2].u1],
        pnp: s.params.type === 'pnp',
        reversed: p.inverse,
        labels: ['①', '②', '③', '④'],
      })
    } else drawDensities(l.ctx, l.pal, { ...base, axes: lensAxes({ y: m.axis.densities }), ni: Math.exp(l.frame.scalars.lnNi), lengths: s.wB > 0 ? [{ u: z[2].u0, len: Math.min(0.6, l.frame.scalars.L * (z[2].u1 - z[2].u0)), label: s.params.type === 'npn' ? 'L_n' : 'L_p', dir: 1 }] : [] })
  },
  // γ und α_T gibt es wie B (currentGain) nur, solange der Emitter injiziert (S. 190, 205); gesperrt oder
  // invers wären es Verhältnisse winziger Ströme ohne Bedeutung: dann „–“
  rows: (s) => {
    const fwd = injects(s)
    return [
      { quantity: 'B', formula: 'B', value: currentGain(s) },
      { quantity: 'gamma', formula: 'gamma', value: fwd ? s.gamma : NaN },
      { quantity: 'alphaT', formula: 'alphaT', value: fwd ? s.alphaT : NaN },
    ]
  },
  marks: (s, c, key) => {
    if (key !== 'UCE') return []
    void c
    // ohne Durchlass an BE trennt U_CE = U_BE nicht die Sättigung ab, sondern den inversen Betrieb
    if (s.params.UBE <= 0) return []
    return [{ key: 'satBorder', at: s.params.UBE, label: m.marks.satBorder }]
  },
  badgeAt: (f) => ({ u: (f.zones[2].u0 + f.zones[2].u1) / 2, bottom: false }),
  readout: (s, f, u) => [
    { q: 'n', v: frameAt(f, 'n', u) },
    { q: 'p', v: frameAt(f, 'p', u) },
    { q: 'E', v: frameAt(f, 'E', u) },
    { q: 'WL−WF', v: frameAt(f, 'WL', u) - frameAt(f, 'WFn', u) },
  ].slice(0, s ? 4 : 0),
  chart: (key, s, p, c, opts) => bipolarChart(key, s, P(p), c, opts.log),
  mapPairs: [
    // die vier Betriebsbereiche (S. 206–211)
    ['UBE', 'UBC'],
    ['UBE', 'UCE'],
    // Lawine am Kollektor über den Dotierungen von Basis und Kollektor (S. 146, 236)
    ['UCE', 'NC'],
    ['UCE', 'NB'],
    ['NB', 'NC'],
  ],
  mapDefault: ['UBE', 'UBC'],
}

/**
 * Der Emitter injiziert, und am Kollektor kommt etwas an (bei U_CE ≈ 0 injiziert der Kollektor ebenso
 * viel zurück): nur dann beschreiben B, γ und α_T den Transistor
 */
const injects = (s: BipolarState) => s.params.UBE > 0 && s.j.nE > 0 && s.j.nC > 0

/**
 * Stromverstärkung B, für Zeile und Diagramm dieselbe: nur wenn I_C und I_B beide in Durchlassrichtung
 * des Transistors fließen. In tiefer Sättigung kehrt I_C um, durch Lawine oder Sperrstrom des Kollektors
 * I_B; dann gibt es keine (NaN).
 */
const currentGain = (s: BipolarState) => (injects(s) && s.j.C > 0 && s.j.B > 0 ? s.B : NaN)

/** Warum es hier kein B und kein β gibt: die Lawine kehrt I_B um, sonst ein Sperrstrom */
function noGain(s: BipolarState): string {
  return s.j.B < 0 && s.j.aval > -s.j.B ? m.noGainAvalanche : m.noGain
}

function bipolarChart(key: string, s: BipolarState, prm: BipolarParams, c: Constants, log: boolean): ChartSpec {
  const name = m.charts[key]
  const sg = s.sign
  switch (key) {
    case 'output': {
      // über den ganzen Bereich des Reglers (auch U_CE < 0, invers), linear oder logarithmisch
      const series: ChartSpec['series'] = []
      const ubes = [-0.06, -0.03, 0, 0.03, 0.06].map((d) => prm.UBE + d)
      const show = (v: number) => (log ? Math.max(Math.abs(v), 1e-20) : v)
      // gleiche Schritte, feiner im Übergang zur Sättigung, dazu der Arbeitspunkt: er liegt auf der Kurve
      const uces = Array.from({ length: 73 }, (_, i) => BIPOLAR_UCE.min + ((BIPOLAR_UCE.max - BIPOLAR_UCE.min) * i) / 72)
      for (let i = -17; i <= 17; i++) uces.push(i * 0.02)
      uces.push(prm.UCE)
      uces.sort((a, b) => a - b)
      let top = 0
      let low = 0
      for (const UBE of ubes) {
        const xs: number[] = []
        const ys: number[] = []
        for (const UCE of uces) {
          const q = { ...prm, UBE, UCE }
          const st = evaluateBipolar(q, c, { quick: true })
          xs.push(UCE)
          // jenseits der Grenzen der Regler endet die Kennlinie
          if (!within('bipolar', q, st, c)) {
            ys.push(NaN)
            continue
          }
          ys.push(show(st.j.C))
          top = Math.max(top, st.j.C)
          low = Math.min(low, st.j.C)
        }
        series.push({ x: xs, y: ys, color: UBE === prm.UBE ? 'fg' : 'ring', width: UBE === prm.UBE ? 2 : 1 })
      }
      // Verlängerung bis U_ea (nur linear: dort ist sie eine Gerade), zum Strom durch die Basis, aus dem
      // U_ea kommt
      const early = !log && Number.isFinite(s.Uea) && s.Uea > 0 && s.Uea < 60
      if (early) series.push({ x: [-s.Uea, prm.UCE], y: [0, s.j.nC], color: 'ring', dashed: true })
      return {
        x: { label: `${m.axis.voltage} ${sg > 0 ? 'U_CE' : '−U_CE'} in V`, min: early ? Math.min(-s.Uea, BIPOLAR_UCE.min) : BIPOLAR_UCE.min, max: BIPOLAR_UCE.max },
        y: log
          ? { label: `${m.axis.collectorCurrent} |j_C| in A/cm²`, log: true }
          : { label: `${m.axis.collectorCurrent} ${sg > 0 ? 'j_C' : '−j_C'} in A/cm²`, min: Math.max(low * 1.1, -0.5 * top), max: top * 1.1 },
        series,
        point: { x: prm.UCE, y: show(s.j.C) },
        scaleToggle: true,
        guides: early ? [{ x: -s.Uea, text: `U_ea = ${fmtQ(s.Uea, 'Uea')}` }] : [],
        description: m.chartDescription(name, `U_CE = ${fmtQ(sg * prm.UCE, 'UCE')}, j_C = ${fmtQ(sg * s.j.C, 'jC')}${Number.isFinite(s.Uea) ? `, U_ea = ${fmtQ(s.Uea, 'Uea')}` : ''}`),
      }
    }
    case 'transfer': {
      const xs: number[] = []
      const jc: number[] = []
      const jb: number[] = []
      // über den ganzen Regler (auch U_BE < 0), auf seiner gestauchten Achse; dazu der Arbeitspunkt: er
      // liegt auf der Kurve
      const at = Array.from({ length: 101 }, (_, i) => -1 + (2 * i) / 100)
      at.push(BIPOLAR_UBE.toS(prm.UBE))
      at.sort((a, b) => a - b)
      for (const sPos of at) {
        const UBE = BIPOLAR_UBE.toU(sPos)
        const st = evaluateBipolar({ ...prm, UBE }, c, { quick: true })
        const ok = within('bipolar', { ...prm, UBE }, st, c)
        xs.push(sPos)
        jc.push(!ok ? NaN : log ? Math.max(Math.abs(st.j.C), 1e-20) : st.j.C)
        jb.push(!ok ? NaN : log ? Math.max(Math.abs(st.j.B), 1e-20) : st.j.B)
      }
      return {
        x: { label: `${m.axis.voltage} ${sg > 0 ? 'U_BE' : '−U_BE'} in V`, ticks: voltageTicks(BIPOLAR_UBE, [-5, -1, 0, 0.3, 0.6, 0.9]), min: -1, max: 1 },
        y: { label: `${m.axis.currentDensity} ${log ? '|j|' : sg > 0 ? 'j' : '−j'} in A/cm²`, log },
        series: [
          { x: xs, y: jc, color: 'fg', width: 2, label: 'j_C' },
          { x: xs, y: jb, color: 'fermi', width: 2, label: 'j_B' },
        ],
        point: { x: BIPOLAR_UBE.toS(prm.UBE), y: log ? Math.abs(s.j.C) : s.j.C },
        scaleToggle: true,
        description: m.chartDescription(name, `U_BE = ${fmtQ(sg * prm.UBE, 'UBE')}, j_C = ${fmtQ(sg * s.j.C, 'jC')}, j_B = ${fmtQ(sg * s.j.B, 'jB')}`),
      }
    }
    case 'betaIc': {
      const xs: number[] = []
      const ys: number[] = []
      // ab 0,2 V oder dem kleineren U_BE des Arbeitspunkts; der liegt auf der Kurve
      const here = currentGain(s)
      const from = here > 0 ? Math.min(0.2, prm.UBE) : 0.2
      const ubes = Array.from({ length: 81 }, (_, i) => from + ((0.95 - from) * i) / 80)
      ubes.push(prm.UBE)
      ubes.sort((a, b) => a - b)
      for (const UBE of ubes) {
        const st = evaluateBipolar({ ...prm, UBE }, c, { quick: true })
        const B = currentGain(st)
        if (B > 0 && within('bipolar', { ...prm, UBE }, st, c)) {
          xs.push(st.j.C)
          ys.push(B)
        }
      }
      const some = xs.length > 0
      return {
        // ohne Kurve eine feste Achse
        x: { label: `${m.axis.collectorCurrent} ${sg > 0 ? 'j_C' : '−j_C'} in A/cm²`, log: true, min: some ? undefined : 1e-6, max: some ? undefined : 1e4 },
        y: { label: `${m.axis.gain} B`, min: 0 },
        series: [{ x: xs, y: ys, color: 'fg', width: 2 }],
        point: here > 0 ? { x: s.j.C, y: here } : undefined,
        note: here > 0 ? undefined : noGain(s),
        description: m.chartDescription(name, here > 0 ? `B = ${formatNumber(here)}` : noGain(s)),
      }
    }
    default: {
      const xs: number[] = []
      const ys: number[] = []
      const b0 = s.beta
      const gain = currentGain(s) > 0 && b0 > 0 && s.fbeta > 0
      for (let i = 0; i <= 80; i++) {
        const f = 10 ** (3 + (9 * i) / 80)
        xs.push(f)
        ys.push(gain ? b0 / Math.sqrt(1 + (f / s.fbeta) ** 2) : NaN)
      }
      return {
        x: { label: `${m.axis.frequency} f in Hz`, log: true },
        y: { label: `${m.axis.smallSignalGain} |β|`, log: true, min: gain ? undefined : 1, max: gain ? undefined : 1e3 },
        series: [{ x: xs, y: ys, color: 'fg', width: 2 }],
        guides: gain
          ? [
              { x: s.fbeta, text: `f_β = ${fmtQ(s.fbeta, 'fbeta')}`, bottom: true },
              { x: s.fT, text: `f_T = ${fmtQ(s.fT, 'fT')}`, bottom: true },
            ]
          : [],
        note: gain ? undefined : noGain(s),
        description: m.chartDescription(name, gain ? `β₀ = ${formatNumber(b0)}, f_β = ${fmtQ(s.fbeta, 'fbeta')}, f_T = ${fmtQ(s.fT, 'fT')}` : noGain(s)),
      }
    }
  }
}

export const bipolarTicks = { UBE: () => voltageTicks(BIPOLAR_UBE, [-5, -1, 0, 0.6, 0.9]), UCE: () => voltageTicks(BIPOLAR_UCE, [-2, 0, 1, 5, 10]) }
