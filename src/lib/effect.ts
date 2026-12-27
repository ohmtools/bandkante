import { carriesByHoles } from "~/lib/crystal/solve";
import type { State, StateOf } from "~/lib/device";
import { isFlattened } from "~/lib/junction/cases";
import type { Run } from "~/lib/time";

/** Where drift bends the profile that diffusion makes, L wide or as wide as the bar, by less than about a third */
function isHeldTogether(state: StateOf["crystal"]) {
  const { settings, values, ambipolar, tau, L } = state;
  const reach = Math.min(L, settings.length);
  const drift = Math.abs(ambipolar * (values.E ?? 0)) * tau;
  return drift * reach < 0.3 * L * L;
}

/** What a state shows, by its key in `EFFECTS`: its case, or that case with a text of its own */
export function effectIn(state: State): string {
  if (state.simulation === "crystal" && state.case === "fieldLight")
    return isHeldTogether(state) ? "fieldLightHeld" : "fieldLight";
  // Only electrons in GaAs get slower again in a strong field.
  if (state.simulation === "crystal" && state.case === "saturation") {
    const { n = 0, p = 0, mun = 0, mup = 0 } = state.values;
    const hasTop =
      state.settings.material === "GaAs" && !carriesByHoles({ n, p, mun, mup });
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
