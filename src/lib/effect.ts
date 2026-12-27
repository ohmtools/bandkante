import type { State, StateOf } from "~/lib/device";
import { isFlattened } from "~/lib/junction/cases";
import type { Run } from "~/lib/time";

/** With nearly as many electrons as holes an excess drifts ten times more slowly than either. */
function isHeldTogether({ values, ambipolar }: StateOf["crystal"]) {
  const { vn = 0, vp = 0, E = 0 } = values;
  return Math.abs(ambipolar * E) < Math.min(Math.abs(vn), Math.abs(vp)) / 10;
}

/** What a state shows, by its key in `EFFECTS`: its case, or that case with a text of its own */
export function effectIn(state: State): string {
  if (state.simulation === "crystal" && state.case === "fieldLight")
    return isHeldTogether(state) ? "fieldLightHeld" : "fieldLight";
  // Only electrons in GaAs get slower again in a strong field.
  if (state.simulation === "crystal" && state.case === "saturation") {
    const { n = 0, p = 0, mun = 0, mup = 0 } = state.values;
    const hasTop = state.settings.material === "GaAs" && p * mup <= n * mun;
    return hasTop ? "saturationGaAs" : "saturation";
  }
  if (state.simulation === "junction") {
    const hasOwnText = ["ideal", "recombination"].includes(state.case);
    if (hasOwnText && isFlattened(state)) return `${state.case}WithBulk`;
  }
  return state.case;
}

/** What the device shows: the effect of the settings, or the charge that delays it */
export const effectOf = ({ change, t }: Run): string =>
  change.storage === undefined || change.hasEnded(t)
    ? effectIn(change.end)
    : "storage";
