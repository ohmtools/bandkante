import type { DeviceState } from "~/lib/device";
import type { Layered } from "~/lib/profile";
import type { Began } from "~/lib/stored";

import type { valuesOf } from "./solve";

export type BipolarCase =
  | "punch"
  | "avalanche"
  | "equilibrium"
  | "active"
  | "saturation"
  | "inverse"
  | "cutoff";

export interface BipolarState
  extends
    DeviceState<"bipolar", BipolarCase, ReturnType<typeof valuesOf>>,
    Layered {
  /** During a change */
  began?: Began;
  /** Gain for small signals at low frequencies */
  beta0: number;
  /** The zone fills the collector and grows no further. */
  isCollectorFull: boolean;
  /** Voltages at the junctions themselves, V */
  UjBE: number;
  UjBC: number;
  /** Diffusion voltages of the two junctions, V */
  UDBE: number;
  UDBC: number;
  /** What the emitter injects into the base without the collector's junction, A/cm² */
  jInjected: number;
  /** What the avalanche adds to j_C and takes from j_B, A/cm² */
  jAvalanche: number;
  /** ① to ④ of the lens "currents", shares of the largest terminal current */
  shares: Shares;
}

export interface Shares {
  injected: number;
  back: number;
  recombined: number;
  other: number;
  isInverse: boolean;
  isExaggerated: boolean;
}
