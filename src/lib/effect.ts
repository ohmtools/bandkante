import type { State, StateOf } from "~/lib/device";
import type { Run } from "~/lib/time";

/** How many U_T of voltage take the current e times as high */
const STEEPNESS: Readonly<Record<string, number>> = {
  ideal: 1,
  recombination: 2,
};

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
  if (state.simulation === "junction" && state.case in STEEPNESS) {
    const { j = 0, UT = 0 } = state.values;
    const isHalfAsSteep = state.R * j > STEEPNESS[state.case] * UT;
    return isHalfAsSteep ? `${state.case}WithBulk` : state.case;
  }
  return state.case;
}

/** What the device shows: the effect of the settings, or the charge that delays it */
export const effectOf = ({ change, t }: Run): string =>
  change.storage === undefined || change.hasEnded(t)
    ? effectIn(change.end)
    : "storage";
