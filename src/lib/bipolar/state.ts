import type { DeviceState } from "~/lib/device";
import type { Layered } from "~/lib/profile";

export type BipolarCase =
  | "punch"
  | "avalanche"
  | "equilibrium"
  | "active"
  | "saturation"
  | "inverse"
  | "cutoff";

export interface BipolarState
  extends DeviceState<"bipolar", BipolarCase>, Layered {
  /** Voltages at the junctions themselves, V */
  UjBE: number;
  UjBC: number;
  /** ① to ④ of the lens "currents", shares of the largest terminal current */
  shares: {
    injected: number;
    back: number;
    recombined: number;
    other: number;
    isInverse: boolean;
    isExaggerated: boolean;
  };
}
