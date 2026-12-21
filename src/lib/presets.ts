// Voreinstellungen je Simulation: ein paar klassische Bauelemente und Arbeitspunkte, auf einen Tipp
// eingestellt (Knopf in der Kopfleiste). Die erste ist immer der Ausgangszustand beim ersten Laden.
// Jede ist vollständig: Ausgangszustand und Änderung, so ergibt sie immer dasselbe Bild. `expect`
// ist der Fall, den die Erkennung dort meldet (Test in `presets.test.ts`); Namen und Beschreibungen
// stehen in `src/messages.ts` unter `presetList`.
import { sameValue } from '@/lib/params'
import type { Sim } from '@/lib/sims'
import { BIPOLAR_INITIAL, type BipolarParams } from '@/lib/sims/bipolar'
import { CRYSTAL_INITIAL, type CrystalParams } from '@/lib/sims/crystal'
import { JUNCTION_INITIAL, type JunctionParams } from '@/lib/sims/junction'
import { MOSFET_INITIAL, type MosfetParams } from '@/lib/sims/mosfet'

export type Preset = {
  /** Schlüssel der Texte: `presetList[sim][id]` */
  id: string
  params: Record<string, unknown>
  /** der Fall, den die Erkennung dort meldet */
  expect: string
}

function presets<P extends object>(initial: P, list: { id: string; patch: Partial<P>; expect: string }[]): Preset[] {
  return list.map((p) => ({ id: p.id, params: { ...initial, ...p.patch } as Record<string, unknown>, expect: p.expect }))
}

export const PRESETS: Record<Sim, Preset[]> = {
  crystal: presets<CrystalParams>(CRYSTAL_INITIAL, [
    { id: 'initial', patch: {}, expect: 'exhaustion' },
    { id: 'intrinsic', patch: { ND: 0, NA: 0 }, expect: 'intrinsic' },
    { id: 'pSi', patch: { ND: 0, NA: 1e16 }, expect: 'exhaustion' },
    { id: 'freezeout', patch: { ND: 1e15, T: 50 }, expect: 'freezeout' },
    { id: 'photo', patch: { light: 0.3, U: 2 }, expect: 'fieldLight' },
    { id: 'insulator', patch: { material: 'SiO2', ND: 0, NA: 0 }, expect: 'insulator' },
  ]),
  junction: presets<JunctionParams>(JUNCTION_INITIAL, [
    { id: 'initial', patch: {}, expect: 'equilibrium' },
    { id: 'forward', patch: { U: 0.45 }, expect: 'ideal' },
    { id: 'zener', patch: { ND: 5e17, U: -5 }, expect: 'zener' },
    { id: 'tunnel', patch: { NA: 1e19, ND: 1e19, U: 0.1 }, expect: 'tunnel' },
    { id: 'schottky', patch: { metal: true, ND: 1e16, U: 0.25 }, expect: 'schottky' },
    { id: 'solar', patch: { light: 0.6, U: 0.4 }, expect: 'solar' },
    { id: 'led', patch: { material: 'GaAs', ND: 1e16, U: 1.3 }, expect: 'strong' },
  ]),
  bipolar: presets<BipolarParams>(BIPOLAR_INITIAL, [
    { id: 'initial', patch: {}, expect: 'active' },
    { id: 'pnp', patch: { type: 'pnp' }, expect: 'active' },
    { id: 'saturation', patch: { UCE: 0.1 }, expect: 'saturation' },
    { id: 'cutoff', patch: { UBE: 0 }, expect: 'cutoff' },
    { id: 'inverse', patch: { UBE: 0, UCE: -0.65 }, expect: 'inverse' },
  ]),
  mosfet: presets<MosfetParams>(MOSFET_INITIAL, [
    { id: 'initial', patch: {}, expect: 'saturation' },
    { id: 'triode', patch: { UGS: 2, UDS: 0.2 }, expect: 'triode' },
    { id: 'cutoff', patch: { UGS: 0.2 }, expect: 'cutoff' },
    { id: 'pfet', patch: { type: 'pfet' }, expect: 'saturation' },
    { id: 'depletion', patch: { NK: 1e18, UGS: 0 }, expect: 'saturation' },
    { id: 'short', patch: { L: 0.1e-4 }, expect: 'saturation' },
  ]),
}

/**
 * Die Voreinstellung, die den Parametern entspricht (`sameValue`), oder keine. Der Lesekopf des MOSFET und eine
 * Lampe, die nicht leuchtet, zählen nicht: ihr Ort ändert das Bauelement nicht.
 */
export function presetOf(sim: Sim, params: Record<string, unknown>): string | null {
  const counts = (k: string) => k !== 'cut' && (k !== 'lamp' || !!params.light)
  const hit = PRESETS[sim].find((p) => Object.keys(p.params).every((k) => !counts(k) || sameValue(p.params[k], params[k])))
  return hit ? hit.id : null
}
