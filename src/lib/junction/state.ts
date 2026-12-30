import type { DeviceState } from "~/lib/device";
import type { LitPart } from "~/lib/light";
import type { Layered } from "~/lib/profile";

import type { Began } from "~/lib/stored";

import type { valuesOf } from "./describe";

export type JunctionCase =
  | "vanish"
  | "thermal"
  | "zener"
  | "avalanche"
  | "photodiode"
  | "solar"
  | "equilibrium"
  | "reverse"
  | "tunnel"
  | "schottky"
  | "strong"
  | "recombination"
  | "ideal";

export interface JunctionState
  extends
    DeviceState<"junction", JunctionCase, ReturnType<typeof valuesOf>>,
    Layered {
  light: LitPart | null;
  /** While stored charge flows off after switching into reverse */
  isStoring: boolean;
  /** During a process that brings or takes stored charge */
  began?: Began;
  /** Electrons into the p region, A/cm²; holes into the n region are `values.jpS`. */
  jn: number;
  /** Electrons over the barrier of a metal, A/cm² */
  jTh: number;
  /** Bulk resistance, Ω·cm² */
  R: number;
  /** Time constant of the small signal, s */
  tauD: number;
  /** The depletion zone ends at a contact: other formulas for w and |E|max hold. */
  isAtContact: boolean;
  /** Strength of the recombination that is seen, 0 to 1 */
  glow: number;
  /** What the glow is, where it comes out as light and is strong enough to name its wavelength */
  colour: "infrared" | "visible" | "ultraviolet" | null;
}
