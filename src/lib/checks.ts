// Warnung bei unzuverlässigen Ergebnissen, zweite Prüfung (Abschnitt 7): Mehrere kleine Änderungen
// der Konstanten können zusammen zu viel sein. Nach jeder Änderung prüft die App die Voraussetzungen
// der Gleichungen und warnt nur, wenn eine mit den geänderten Konstanten verletzt ist, mit den
// Standardwerten bei denselben Parametern aber nicht. Die Grenzen hier sind selbst keine Einstellung.
import { DEFAULTS, changed, type Constants } from '@/lib/constants'
import { violatedLimits } from '@/lib/limits'
import { allFinite } from '@/lib/physics/numeric'
import { evaluateBipolar, type BipolarParams } from '@/lib/sims/bipolar'
import { evaluateCrystal, type CrystalParams } from '@/lib/sims/crystal'
import { evaluateJunction, type JunctionParams } from '@/lib/sims/junction'
import { evaluateMosfet, type MosfetParams } from '@/lib/sims/mosfet'
import type { Sim } from '@/lib/sims'

export const ASSUMPTIONS = ['doping', 'boltzmann', 'barrier', 'collisions', 'solver', 'limits'] as const
export type Assumption = (typeof ASSUMPTIONS)[number]

/** Thermische Geschwindigkeit für die freie Weglänge 3·D/v_th, fest */
const VTH = 1e7

/** Welche Voraussetzungen im Zustand verletzt sind */
export function violated(sim: Sim, params: Record<string, unknown>, c: Constants): Assumption[] {
  const out = new Set<Assumption>()
  try {
    switch (sim) {
      case 'crystal': {
        const p = params as CrystalParams
        const s = evaluateCrystal(p, c, { profiles: false })
        if (!allFinite([s.eq.n, s.eq.p, s.j, s.sigma, s.eq.eta])) out.add('solver')
        if (p.material !== 'SiO2') {
          const kT = s.mat.UT
          if (s.eq.eta < 3 * kT || s.mat.Wg - s.eq.eta < 3 * kT) out.add('boltzmann')
          const mfp = (3 * Math.max(s.Dn, s.Dp)) / VTH
          if (mfp > p.length / 5) out.add('collisions')
        }
        break
      }
      case 'junction': {
        const p = params as JunctionParams
        const s = evaluateJunction(p, c, { quick: true })
        if (!allFinite([s.j.total, s.UD, s.w, s.Uj])) out.add('solver')
        const minN = p.metal ? p.ND : Math.min(p.NA, p.ND)
        if (s.mat.ni > 0.1 * minN) out.add('doping')
        const e3 = Math.exp(-3)
        if (p.ND > e3 * s.mat.NL || (!p.metal && p.NA > e3 * s.mat.NV)) out.add('boltzmann')
        if (s.UD < 4 * s.mat.UT) out.add('barrier')
        const mfp = (3 * Math.max(s.n.D, s.p.D)) / VTH
        const shortest = p.metal ? s.n.wNeutral : Math.min(s.n.wNeutral, s.p.wNeutral)
        if (mfp > shortest / 5) out.add('collisions')
        break
      }
      case 'bipolar': {
        const p = params as BipolarParams
        const s = evaluateBipolar(p, c, { quick: true })
        if (!allFinite([s.j.C, s.j.B, s.j.E, s.wB])) out.add('solver')
        if (s.mat.ni > 0.1 * Math.min(p.NE, p.NB, p.NC)) out.add('doping')
        const e3 = Math.exp(-3)
        // npn: Emitter und Kollektor n (gegen N_L), Basis p (gegen N_V); beim pnp umgekehrt
        const [Nn, Np] = p.type === 'pnp' ? [s.mat.NV, s.mat.NL] : [s.mat.NL, s.mat.NV]
        if (Math.max(p.NE, p.NC) > e3 * Nn || p.NB > e3 * Np) out.add('boltzmann')
        if (Math.min(s.UD_BE, s.UD_BC) < 4 * s.mat.UT) out.add('barrier')
        const mfp = (3 * Math.max(s.DB, s.DE, s.DC)) / VTH
        if (!s.punch && mfp > Math.min(s.wB, s.wE, s.wC) / 5) out.add('collisions')
        break
      }
      case 'mosfet': {
        const p = params as MosfetParams
        const s = evaluateMosfet(p, c, { quick: true })
        if (!allFinite([s.ID, s.Uth, s.gm])) out.add('solver')
        if (s.mat.ni > 0.1 * p.NA) out.add('doping')
        // nFET: p-Substrat (gegen N_V), pFET: n-Substrat (gegen N_L)
        if (p.NA > Math.exp(-3) * (p.type === 'pfet' ? s.mat.NL : s.mat.NV)) out.add('boltzmann')
        if (2 * s.phib < 4 * s.mat.UT) out.add('barrier')
        break
      }
    }
  } catch {
    out.add('solver')
  }
  // Die App zeigt nur Erlaubtes (`sanitize`): Verbotenes also nur, wenn die Konstanten auch den
  // Ausgangszustand verbieten. Dann hält keine Grenze einen Regler an, und die Kennlinien sind leer.
  if (!out.has('solver') && violatedLimits(sim, params, c).length > 0) out.add('limits')
  return [...out]
}

export type ModelWarning = { assumption: Assumption; constants: string[] }

/**
 * Die Warnungen der zweiten Prüfung: verletzt mit den geänderten Konstanten, nicht aber mit den
 * Standardwerten. Dazu die geänderten Konstanten, ohne die die Voraussetzung wieder gilt.
 */
export function modelWarnings(sim: Sim, params: Record<string, unknown>, c: Constants): ModelWarning[] {
  const keys = changed(c)
  if (keys.length === 0) return []
  const now = violated(sim, params, c)
  if (now.length === 0) return []
  const base = new Set(violated(sim, params, DEFAULTS))
  const out: ModelWarning[] = []
  for (const a of now) {
    if (base.has(a)) continue
    const culprits = keys.filter((k) => !violated(sim, params, { ...c, [k]: DEFAULTS[k] }).includes(a))
    out.push({ assumption: a, constants: culprits.length ? culprits : keys })
  }
  return out
}
