import { clamp } from "~/lib/clamp";
import type { Glide } from "~/lib/device";
import type { SettingsOf, Simulation } from "~/lib/settings";

/** A process lasts so many main times. */
export const LASTS = 6;

/** From this share of a process on it fades into the steady state, whatever little is still on its way. */
const FADE = 0.85;

/** How far it has faded into that, 0 to 1 */
export const fadeAt = (t: number, duration: number) =>
  clamp((t / duration - FADE) / (1 - FADE));

/** 0 at the beginning, 1 from 6τ on */
const shareAt = (t: number, tau: number) => {
  if (t <= 0) return 0;
  return t >= LASTS * tau ? 1 : Math.expm1(-t / tau) / Math.expm1(-LASTS);
};

type Way = (from: number, to: number, share: number) => number;

const evenly: Way = (from, to, share) => from + (to - from) * share;
const byLogarithm: Way = (from, to, share) => from * (to / from) ** share;
/** So does ln n_i. */
const byInverse: Way = (from, to, share) => 1 / evenly(1 / from, 1 / to, share);

export const LIGHT: readonly string[] = ["light", "hnu", "lamp"];

/** What is not here has its new value at once. */
const WAYS: Readonly<Record<string, Way>> = {
  T: byInverse,
  tau0: byLogarithm,
  WB: byLogarithm,
  U: evenly,
  UBE: evenly,
  UCE: evenly,
  UGS: evenly,
  UDS: evenly,
  UBS: evenly,
};

export function glideOf<S extends Simulation>(
  from: SettingsOf[S],
  to: SettingsOf[S],
  tau: number,
  isSteady = false,
): Glide<S> {
  const [before, after] = [from, to] as unknown as Record<string, number>[];
  const isNew = (name: string) => before[name] !== after[name];
  // New light with the old lifetime would give a current that neither state has.
  const isAtOnce = (name: string) =>
    !(name in WAYS) || (name === "tau0" && LIGHT.some(isNew));
  const gliding = Object.keys(after).filter(
    (name) => isNew(name) && !isAtOnce(name),
  );
  const share = (t: number) => shareAt(t, tau);
  return {
    from,
    to,
    tau,
    isSteady,
    share,
    at(t) {
      const k = share(t);
      if (k === 0) return from;
      if (k === 1) return to;
      const between = gliding.map((name) => [
        name,
        WAYS[name](before[name], after[name], k),
      ]);
      return { ...to, ...Object.fromEntries(between) };
    },
  };
}
