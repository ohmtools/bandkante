import type { DeviceState } from "~/lib/device";
import type { LitPart } from "~/lib/light";
import type { Layered } from "~/lib/profile";

export type JunctionCase =
  | "vanish"
  | "thermal"
  | "zener"
  | "zenerAvalanche"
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
  extends DeviceState<"junction", JunctionCase>, Layered {
  light: LitPart | null;
  /** While stored charge flows off after switching into reverse */
  isStoring: boolean;
}
