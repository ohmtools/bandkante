import { type Constants, DEFAULTS } from "~/lib/constants";
import type { Glide } from "~/lib/device";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";

import { begin } from "./process";
import { solve } from "./solve";
import type { CrystalState } from "./state";

/** What a case of the reference values gives: what differs from the initial state */
export type Given = Partial<SettingsOf["crystal"]> & {
  constants?: Partial<Constants>;
};

export const solved = ({ constants, ...given }: Given = {}) =>
  solve({ ...INITIAL.crystal, ...given }, { ...DEFAULTS, ...constants });

/** The settings on their way, as `time.md` has it: U and 1/T evenly, τ₀ by its logarithm, light at once */
export function glideTo(
  shown: CrystalState,
  change: Partial<SettingsOf["crystal"]>,
): Glide<"crystal"> {
  const from = shown.settings;
  const to = { ...from, ...change };
  const tau = Math.max(shown.tau, solve(to, shown.constants).tau);
  const share = (t: number) =>
    Math.min(1, Math.max(0, Math.expm1(-t / tau) / Math.expm1(-6)));
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;
  const at = (t: number) => {
    const k = share(t);
    if (k === 1) return to;
    const { U, T, tau0 } = from;
    if (k === 0) return { ...to, U, T, tau0 };
    return {
      ...to,
      U: mix(U, to.U, k),
      T: 1 / mix(1 / T, 1 / to.T, k),
      tau0: Math.exp(mix(Math.log(tau0), Math.log(to.tau0), k)),
    };
  };
  return { from, to, tau, share, at };
}

/** What a change begins */
export const changed = (
  shown: CrystalState,
  change: Partial<SettingsOf["crystal"]>,
) => begin(shown, glideTo(shown, change));
