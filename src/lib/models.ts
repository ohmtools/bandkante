// Die vier Modelle ohne Oberfläche: dieselben reinen Funktionen wie auf der Werkbank, für Rechnungen
// außerhalb von React (Web Worker, Tests).
import type { Constants } from '@/lib/constants'
import { detectBipolar, evaluateBipolar, type BipolarParams, type BipolarState } from '@/lib/sims/bipolar'
import type { Detected } from '@/lib/sims/common'
import { detectCrystal, evaluateCrystal, type CrystalParams, type CrystalState } from '@/lib/sims/crystal'
import { detectJunction, evaluateJunction, type JunctionParams, type JunctionState } from '@/lib/sims/junction'
import { detectMosfet, evaluateMosfet, type MosfetParams, type MosfetState } from '@/lib/sims/mosfet'
import type { Sim } from '@/lib/sims'

export type Params = Record<string, unknown>
type Opts = { profiles?: boolean; quick?: boolean }

export const MODELS: Record<Sim, { evaluate: (p: Params, c: Constants, opts?: Opts) => unknown; detect: (s: unknown, c: Constants) => Detected }> = {
  crystal: {
    evaluate: (p, c, o) => evaluateCrystal(p as unknown as CrystalParams, c, o),
    detect: (s, c) => detectCrystal(s as CrystalState, c),
  },
  junction: {
    evaluate: (p, c, o) => evaluateJunction(p as unknown as JunctionParams, c, o),
    detect: (s, c) => detectJunction(s as JunctionState, c),
  },
  bipolar: {
    evaluate: (p, c, o) => evaluateBipolar(p as unknown as BipolarParams, c, o),
    detect: (s, c) => detectBipolar(s as BipolarState, c),
  },
  mosfet: {
    evaluate: (p, c, o) => evaluateMosfet(p as unknown as MosfetParams, c, o),
    detect: (s, c) => detectMosfet(s as MosfetState, c),
  },
}
