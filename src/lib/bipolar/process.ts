import { clamp } from "~/lib/clamp";
import type { Glide, Process } from "~/lib/device";
import { mix } from "~/lib/mix";
import { root } from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";
import { begunWith } from "~/lib/stored";
import { LASTS } from "~/lib/time/glide";

import { operate } from "./operate";
import { solve } from "./solve";
import type { BipolarState } from "./state";
import { transistorOf } from "./transistor";

/** Of the width of the base: so much stays neutral at least. */
const LEAST_BASE = 1e-4;

/** The voltages of the moment, but in reverse only as far as the base bears without being punched through */
function withBase(
  { from, to, at }: Glide<"bipolar">,
  t: number,
  { constants }: BipolarState,
): SettingsOf["bipolar"] {
  const settings = at(t);
  const { UBE, UCE, WB } = settings;
  const transistor = transistorOf(settings, constants);
  const forward = Math.max(UBE, 0);
  const saturated = forward - transistor.UDBC;
  const most = Math.max(forward, from.UBE, to.UBE);
  /** First neither junction stays in reverse, then the emitter goes ahead to where it is most forward. */
  const nearer = (k: number) => ({
    UBE: k < 1 ? mix(UBE, forward, k) : mix(forward, most, k - 1),
    UCE: mix(UCE, saturated, clamp(k)),
  });
  const left = (k: number) => {
    const { UBE, UCE } = nearer(k);
    return operate(transistor, UBE, UCE).wB - LEAST_BASE * WB;
  };
  return { ...settings, ...nearer(root(left, 2, 0, 1e-7)) };
}

/**
 * The steady state of the settings on their way. Side by side the voltages may ask for a punched base, which no control
 * reaches: thousands of A/cm² between two states that know nothing of them.
 */
export function begin(
  shown: BipolarState,
  glide: Glide<"bipolar">,
): Process<"bipolar"> {
  const { constants } = shown;
  const end = solve(glide.to, constants);
  const began = begunWith(shown, end);
  const mayPunch = [shown, end].some((state) => state.case === "punch");
  return {
    duration: LASTS * glide.tau,
    at(t) {
      const state = solve(glide.at(t), constants);
      const isPunched = state.case === "punch" && !mayPunch;
      const now = isPunched
        ? solve(withBase(glide, t, shown), constants)
        : state;
      return { ...now, began };
    },
  };
}
