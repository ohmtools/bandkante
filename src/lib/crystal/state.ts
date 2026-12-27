import type { DeviceState } from "~/lib/device";
import type { LitPart } from "~/lib/light";
import type { Layered } from "~/lib/profile";

import type { valuesOf } from "./solve";

export type CrystalCase =
  | "insulator"
  | "compensation"
  | "intrinsic"
  | "freezeout"
  | "exhaustion"
  | "photonWeak"
  | "fieldLight"
  | "strongInjection"
  | "weakInjection"
  | "saturation"
  | "ohm";

export interface CrystalState
  extends
    DeviceState<"crystal", CrystalCase, ReturnType<typeof valuesOf>>,
    Layered {
  /** Share of the majority impurities that is ionised */
  ionised: number;
  /** Donors below W_L and acceptors above W_V, eV; null: not there, or merged with the band */
  levels: { donor: number | null; acceptor: number | null };
  light: LitPart | null;
  /** Pairs beyond equilibrium at x in cm, 0 at both contacts, cm⁻³ */
  excess(x: number): number;
  /** Greatest excess, cm⁻³ */
  excessMax: number;
  /** Length within which the excess decays, cm */
  L: number;
  /** Mobility that carries the excess, cm²/Vs: its sign says where it drifts */
  ambipolar: number;
}
