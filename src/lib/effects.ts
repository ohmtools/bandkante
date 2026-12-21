// Die Effekte K1.1 bis K5.15 (Abschnitt 9 bis 12): wo sie im Parameterraum liegen, woran die
// Erkennung sie erkennt und wohin man schauen soll. Dieselben Parameter benutzen die Tests (jeder
// Effekt ist allein über die Regler erreichbar) und die Anleitung. Texte stehen in
// `src/texts/effects.ts` unter dem Schlüssel des Effekts.
import type { BipolarParams } from '@/lib/sims/bipolar'
import type { CrystalParams } from '@/lib/sims/crystal'
import type { JunctionParams } from '@/lib/sims/junction'
import type { MosfetParams } from '@/lib/sims/mosfet'
import type { Sim } from '@/lib/sims'
import type { Detected } from '@/lib/sims/common'

/**
 * Wie der Effekt erkannt wird: als Fall, als Hinweis, als Vorgang in Zeitlupe (die Anleitung stellt
 * erst `before`, dann `patch` ein) oder in einem Diagramm der Messung.
 */
export type EffectKind = 'case' | 'hint' | 'process' | 'chart'

export type Effect<P> = {
  id: string
  /** Schlüssel des Falls oder Hinweises, sonst ein eigener */
  key: string
  kind: EffectKind
  /** weitere Schlüssel, die derselbe Effekt trägt (Zener oder Lawine …) */
  also?: string[]
  patch: Partial<P>
  before?: Partial<P>
  lens?: string
  chart?: string
  /** Seiten im Skript; „derived“ und „beyond“ statt einer Seite */
  ref: string
}

export const CRYSTAL_EFFECTS: Effect<CrystalParams>[] = [
  { id: 'K1.1', key: 'freezeout', kind: 'case', patch: { material: 'Si', ND: 1e15, NA: 0, T: 50 }, lens: 'bands', chart: 'densityT', ref: 'S. 50, Zusatz Bandlücke S. 7' },
  { id: 'K1.2', key: 'exhaustion', kind: 'case', patch: { material: 'Si', ND: 1e16, NA: 0, T: 300 }, chart: 'densityT', ref: 'S. 49–50' },
  { id: 'K1.3', key: 'intrinsic', kind: 'case', patch: { material: 'Ge', ND: 1e13, NA: 0, T: 400 }, lens: 'bands', chart: 'densityT', ref: 'S. 36, 44' },
  { id: 'K1.4', key: 'minorities', kind: 'hint', patch: { material: 'Si', ND: 1e18, NA: 0, T: 300 }, lens: 'densities', ref: 'S. 52–53' },
  { id: 'K1.5', key: 'ptc', kind: 'hint', also: ['ntc'], patch: { material: 'Si', ND: 1e16, NA: 0, T: 300 }, chart: 'sigmaT', ref: 'derived: S. 50, 66, 73' },
  { id: 'K1.6', key: 'insulator', kind: 'case', patch: { material: 'SiO2', T: 300 }, chart: 'gaps', ref: 'S. 27–28, Zusatz Bandlücke' },
  { id: 'K1.7', key: 'fermiEdge', kind: 'hint', patch: { material: 'Si', ND: 1e16, NA: 0, T: 80 }, lens: 'bands', ref: 'S. 38' },
  { id: 'K1.8', key: 'compensation', kind: 'case', patch: { material: 'Si', ND: 1e16, NA: 1e16, T: 300 }, lens: 'densities', ref: 'beyond' },
  { id: 'K2.1', key: 'ohm', kind: 'case', also: ['saturation'], patch: { material: 'Si', ND: 1e16, NA: 0, T: 300, U: 2, length: 300e-4 }, chart: 'drift', ref: 'S. 60, 72' },
  { id: 'K2.2', key: 'electronHole', kind: 'hint', patch: { material: 'Si', U: 5, length: 300e-4 }, chart: 'drift', ref: 'S. 63' },
  { id: 'K2.3', key: 'scattering', kind: 'hint', patch: { material: 'Si', ND: 1e19, NA: 0, T: 100, U: 0 }, chart: 'mobility', ref: 'S. 65–66' },
  { id: 'K2.4', key: 'weakInjection', kind: 'case', patch: { material: 'Si', ND: 1e16, NA: 0, T: 300, U: 0, light: 0.05, hnu: 1.5, tau0: 10e-9, length: 300e-4, lamp: 0.5 }, lens: 'densities', ref: 'S. 83' },
  { id: 'K2.5', key: 'strongInjection', kind: 'case', patch: { material: 'Si', ND: 1e16, NA: 0, T: 300, U: 0, light: 0.5, hnu: 1.5, tau0: 10e-6, length: 300e-4, lamp: 0.5 }, lens: 'densities', ref: 'S. 83, 139' },
  { id: 'K2.6', key: 'lifetime', kind: 'hint', patch: { material: 'Si', light: 0.5, hnu: 1.5, tau0: 100e-9, U: 0 }, lens: 'densities', ref: 'S. 86–89' },
  { id: 'K2.7', key: 'longSample', kind: 'hint', also: ['shortSample'], patch: { material: 'Si', ND: 1e16, NA: 0, light: 0.3, hnu: 1.5, tau0: 10e-9, length: 1000e-4, lamp: 0.5, U: 0 }, lens: 'densities', ref: 'S. 95–96, 78' },
  { id: 'K2.8', key: 'lightOff', kind: 'process', before: { material: 'Si', ND: 1e16, NA: 0, light: 0.3, hnu: 1.5, tau0: 10e-6, U: 0 }, patch: { light: 0 }, lens: 'densities', ref: 'S. 93–94' },
  { id: 'K2.9', key: 'photonWeak', kind: 'case', patch: { material: 'Si', light: 0.5, hnu: 1.0, U: 0 }, lens: 'bands', ref: 'S. 85, Zusatz Bandlücke S. 8' },
  { id: 'K2.10', key: 'fieldLight', kind: 'case', patch: { material: 'Si', ND: 1e16, NA: 0, light: 0.3, hnu: 1.5, U: 10, tau0: 1e-6, length: 300e-4, lamp: 0.3 }, lens: 'densities', ref: 'beyond' },
]

export const JUNCTION_EFFECTS: Effect<JunctionParams>[] = [
  { id: 'K3.1', key: 'shortRegion', kind: 'hint', also: ['longRegion'], patch: { material: 'Si', NA: 1e18, ND: 4.5e14, Wn: 5e-4, Wp: 300e-4, U: 0.3, tau0: 10e-6 }, lens: 'densities', ref: 'S. 96, 125–127, 189' },
  { id: 'K3.2', key: 'asymmetric', kind: 'hint', patch: { material: 'Si', NA: 1e18, ND: 4.5e14, U: 0 }, lens: 'field', ref: 'S. 111, 119, 128, 145' },
  { id: 'K3.3', key: 'ideal', kind: 'case', also: ['recombination', 'strong'], patch: { material: 'Si', NA: 1e18, ND: 4.5e14, U: 0.35, metal: false }, chart: 'iv', ref: 'S. 138–139' },
  { id: 'K3.4', key: 'reverse', kind: 'case', patch: { material: 'Si', NA: 1e18, ND: 4.5e14, U: -5, metal: false, light: 0 }, lens: 'densities', chart: 'iv', ref: 'derived: S. 127, 140' },
  { id: 'K3.5', key: 'avalanche', kind: 'case', also: ['zener', 'zenerAvalanche'], patch: { material: 'Si', NA: 1e18, ND: 1e17, U: -16, metal: false, light: 0 }, chart: 'iv', ref: 'S. 143–149' },
  { id: 'K3.6', key: 'tunnel', kind: 'case', patch: { material: 'Si', NA: 1e19, ND: 1e19, U: 0.1, metal: false, light: 0 }, chart: 'iv', ref: 'S. 174' },
  { id: 'K3.7', key: 'thermal', kind: 'case', also: ['temperature'], patch: { material: 'Si', NA: 1e18, ND: 1e15, tau0: 10e-9, T: 450, U: -16, metal: false, light: 0 }, chart: 'iv', ref: 'S. 133–135, 142' },
  { id: 'K3.8', key: 'vanish', kind: 'case', patch: { material: 'Ge', NA: 1e14, ND: 1e14, T: 450, U: 0, metal: false }, lens: 'bands', ref: 'derived: S. 44, 117' },
  { id: 'K3.9', key: 'capForward', kind: 'hint', also: ['capReverse'], patch: { material: 'Si', NA: 1e18, ND: 4.5e14, U: 0.4, metal: false }, chart: 'caps', ref: 'S. 154–160' },
  { id: 'K3.10', key: 'highFrequency', kind: 'chart', patch: { material: 'Si', NA: 1e18, ND: 4.5e14, U: 0.4, metal: false }, chart: 'freq', ref: 'S. 157' },
  { id: 'K3.11', key: 'storage', kind: 'process', before: { material: 'Si', NA: 1e18, ND: 4.5e14, U: 0.6, tau0: 10e-6, metal: false, light: 0 }, patch: { U: -5 }, lens: 'densities', chart: 'iv', ref: 'S. 166, 177' },
  { id: 'K3.12', key: 'photodiode', kind: 'case', also: ['solar'], patch: { material: 'Si', NA: 1e18, ND: 4.5e14, U: -2, light: 0.6, hnu: 1.5, lamp: 0.5, metal: false }, chart: 'iv', ref: 'S. 140, 179' },
  { id: 'K3.13', key: 'led', kind: 'hint', also: ['heat'], patch: { material: 'GaAs', NA: 1e18, ND: 1e16, U: 1.3, metal: false, light: 0 }, ref: 'S. 86, 180' },
  { id: 'K3.14', key: 'schottky', kind: 'case', patch: { material: 'Si', ND: 1e16, U: 0.25, metal: true, light: 0 }, chart: 'iv', ref: 'S. 175–178' },
  { id: 'K3.15', key: 'measureUD', kind: 'chart', patch: { material: 'Si', NA: 1e18, ND: 4.5e14, U: -3, metal: false }, chart: 'invC2', ref: 'S. 161' },
]

export const BIPOLAR_EFFECTS: Effect<BipolarParams>[] = [
  { id: 'K4.1', key: 'shortBase', kind: 'hint', also: ['longBase'], patch: { WB: 1e-4, tau0: 1e-6, UBE: 0.65, UCE: 5 }, lens: 'densities', ref: 'S. 96, 189, 204–205' },
  { id: 'K4.2', key: 'profileEnds', kind: 'hint', patch: { UBE: 0.65, UCE: 0.3 }, lens: 'densities', ref: 'S. 185–187, 206–211' },
  { id: 'K4.3', key: 'emitterDoping', kind: 'hint', patch: { NE: 1e17, NB: 1e17, UBE: 0.65, UCE: 5 }, lens: 'currents', ref: 'S. 190, 205' },
  { id: 'K4.4', key: 'inverse', kind: 'case', patch: { UBE: 0, UCE: -0.65 }, lens: 'densities', ref: 'S. 210' },
  { id: 'K4.5', key: 'earlyWeak', kind: 'hint', also: ['earlyStrong'], patch: { NB: 1e17, NC: 3e15, UBE: 0.65, UCE: 5 }, chart: 'output', ref: 'S. 201–202, 232' },
  { id: 'K4.6', key: 'lowCurrent', kind: 'hint', also: ['highCurrent'], patch: { UBE: 0.4, UCE: 5 }, chart: 'betaIc', ref: 'S. 218' },
  { id: 'K4.7', key: 'baseLifetime', kind: 'hint', patch: { WB: 20e-4, tau0: 10e-9, UBE: 0.7, UCE: 5 }, lens: 'currents', ref: 'S. 204–205' },
  { id: 'K4.8', key: 'temperature', kind: 'hint', patch: { T: 400, UBE: 0.65, UCE: 5 }, chart: 'transfer', ref: 'S. 216, 318' },
  { id: 'K4.9', key: 'fastSlow', kind: 'chart', patch: { WB: 0.2e-4, UBE: 0.65, UCE: 5 }, chart: 'betaF', ref: 'derived: S. 231, 63' },
  { id: 'K4.10', key: 'pnp', kind: 'hint', patch: { type: 'pnp', UBE: 0.65, UCE: 5 }, lens: 'currents', ref: 'S. 183' },
  { id: 'K4.11', key: 'avalanche', kind: 'case', patch: { NB: 5e17, NC: 5e17, WB: 1e-4, UBE: 0.65, UCE: 6.3 }, chart: 'output', ref: 'S. 146, 236' },
]

export const MOSFET_EFFECTS: Effect<MosfetParams>[] = [
  { id: 'K5.1', key: 'surfaceStates', kind: 'chart', patch: { UGS: 0.2, UDS: 0, UBS: 0 }, lens: 'cross', ref: 'S. 287–289, Zusatz MOS S. 73–74' },
  { id: 'K5.2', key: 'cutoff', kind: 'case', patch: { UGS: 0.2, UDS: 1, UBS: 0 }, chart: 'transfer', ref: 'S. 299–300, Zusatz MOS S. 72–73' },
  { id: 'K5.3', key: 'substrate', kind: 'hint', patch: { NA: 1e18, UGS: 2, UDS: 1 }, lens: 'cross', ref: 'S. 321' },
  { id: 'K5.4', key: 'oxide', kind: 'hint', patch: { dox: 2e-7, UGS: 2, UDS: 1 }, ref: 'S. 280–282' },
  { id: 'K5.5', key: 'saturation', kind: 'case', also: ['triode', 'pinch'], patch: { UGS: 1, UDS: 1, UBS: 0 }, lens: 'along', ref: 'S. 266–269' },
  { id: 'K5.6', key: 'shortChannel', kind: 'hint', patch: { L: 0.05e-4, UGS: 0.8, UDS: 1 }, chart: 'output', ref: 'S. 279, 304' },
  { id: 'K5.7', key: 'bodyEffect', kind: 'hint', patch: { UBS: -2, UGS: 1, UDS: 1 }, lens: 'cross', ref: 'S. 301–303' },
  { id: 'K5.8', key: 'tempCross', kind: 'hint', patch: { UGS: 1.15, UDS: 1, T: 300 }, chart: 'transfer', ref: 'S. 283, 300' },
  { id: 'K5.9', key: 'pfet', kind: 'hint', patch: { type: 'pfet', UGS: 1, UDS: 1 }, ref: 'S. 260, 63' },
  { id: 'K5.10', key: 'depletionType', kind: 'hint', patch: { NK: 1e18, UGS: 0, UDS: 1 }, chart: 'transfer', ref: 'S. 260' },
  { id: 'K5.11', key: 'gateCaps', kind: 'chart', patch: { UGS: 1.5, UDS: 0.5 }, chart: 'gateCaps', ref: 'S. 290–295' },
  { id: 'K5.12', key: 'quasiFermi', kind: 'hint', patch: { UGS: 1, UDS: 0.5, cut: 0.9 }, lens: 'cross', ref: 'Zusatz MOS S. 71, S. 297–298' },
  { id: 'K5.13', key: 'interface', kind: 'hint', patch: { UGS: 1, UDS: 0.3 }, ref: 'S. 64' },
  { id: 'K5.14', key: 'vsBipolar', kind: 'chart', patch: { UGS: 1, UDS: 1 }, chart: 'transfer', ref: 'S. 318' },
  { id: 'K5.15', key: 'swapped', kind: 'case', patch: { UGS: 1, UDS: -0.4, UBS: 0 }, chart: 'output', ref: 'beyond' },
]

export const EFFECTS: { [K in Sim]: Effect<never>[] } = {
  crystal: CRYSTAL_EFFECTS as Effect<never>[],
  junction: JUNCTION_EFFECTS as Effect<never>[],
  bipolar: BIPOLAR_EFFECTS as Effect<never>[],
  mosfet: MOSFET_EFFECTS as Effect<never>[],
}

/** Der Effekt (K-Nummer) zu einem Fall oder Hinweis einer Simulation */
export function effectOf(sim: Sim, key: string): Effect<never> | undefined {
  return EFFECTS[sim].find((e) => e.key === key || e.also?.includes(key))
}

/**
 * Hinweise, die fast überall gelten, wo ihre Simulation etwas zeigt. In der Karte stehen sie hinter den
 * übrigen, sonst käme ein Hinweis wie „Wer streut“ (immer neben Kalt- oder Heißleiter) nie an die Reihe.
 */
const GENERIC = new Set(['minorities', 'ptc', 'ntc', 'shortBase', 'longBase', 'earlyWeak', 'profileEnds', 'heat', 'asymmetric', 'pfet', 'interface'])

/** Die bis zu zwei Hinweise der Karte „Effekt“ neben dem Fall `key`, die besonderen zuerst */
export function shownHints(detected: Detected, key = detected.case): string[] {
  const hints = detected.hints.filter((h) => h !== key)
  return [...hints.filter((h) => !GENERIC.has(h)), ...hints.filter((h) => GENERIC.has(h))].slice(0, 2)
}

/** Ob die gespiegelten Texte gelten: pnp, pFET und ein Halbleiter mit überwiegenden Akzeptoren */
export function mirroredTexts(sim: Sim, params: Readonly<Record<string, unknown>>): boolean {
  if (sim === 'crystal') return Number(params.NA) > Number(params.ND)
  return params.type === 'pnp' || params.type === 'pfet'
}

/** Seitenangaben, wie im Skript; die Oberfläche übersetzt „S.“ und die beiden Sonderfälle */
export type RefKind = { kind: 'pages'; text: string } | { kind: 'derived'; text: string } | { kind: 'beyond' }

export function parseRef(ref: string): RefKind {
  if (ref === 'beyond') return { kind: 'beyond' }
  if (ref.startsWith('derived: ')) return { kind: 'derived', text: ref.slice(9) }
  return { kind: 'pages', text: ref }
}
