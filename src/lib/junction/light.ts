import type { Constants } from "~/lib/constants";
import type { LitPart } from "~/lib/light";
import type { SettingsOf } from "~/lib/settings";

/** Part of a neutral region that is lit, by the distance from the zone, cm */
export interface Stretch {
  from: number;
  to: number;
}

/** What the lamp lights of the device; g: pairs per cm³ and s, 0 if the photons are too weak */
export type Lit = LitPart & { g: number };

export function litBy(
  { light, hnu, lamp, Wp, Wn }: SettingsOf["junction"],
  { gmaxJunction, coneJunction }: Constants,
  Wg: number,
): Lit | null {
  if (light <= 0) return null;
  const length = Wp + Wn;
  const isStrongEnough = hnu >= Wg;
  return {
    from: Math.max(0, (lamp - coneJunction / 2) * length),
    to: Math.min(length, (lamp + coneJunction / 2) * length),
    isStrongEnough,
    g: isStrongEnough ? gmaxJunction * light : 0,
  };
}

/** How the lit part divides: p region, zone (its length), n region; `from`, `to`: the edges of the zone */
export function shareLight(lit: Lit, from: number, to: number, end: number) {
  const within = (left: number, right: number): Stretch => ({
    from: Math.max(0, left),
    to: Math.max(0, left, right),
  });
  return {
    p: within(from - Math.min(lit.to, from), from - lit.from),
    zone: Math.max(0, Math.min(lit.to, to) - Math.max(lit.from, from)),
    n: within(lit.from - to, Math.min(lit.to, end) - to),
  };
}

/** sinh(x), over e^x */
const scaledSinh = (x: number) => -Math.expm1(-2 * x) / 2;

/** ∫ sinh((W − δ)/L)/sinh(W/L) dδ: the length whose pairs all reach the zone */
export function collectedFrom({ from, to }: Stretch, W: number, L: number) {
  const [half, whole] = [(to - from) / (2 * L), W / L];
  const rest = whole - (from + to) / (2 * L);
  return (
    (2 *
      L *
      Math.exp(rest + half - whole) *
      scaledSinh(rest) *
      scaledSinh(half)) /
    scaledSinh(whole)
  );
}

/** Steady excess at the distance δ from the zone, for g = 1: 0 at both ends of the region of width W */
export function excessByLight(
  { from, to }: Stretch,
  delta: number,
  W: number,
  L: number,
  tau: number,
) {
  // ∫ G(δ, t) dt between two places, of which `far` counts from the end that is not on the side of δ
  const part = (near: number, far: number, length: number) => {
    if (length <= 0) return 0;
    const [a, b, half] = [near / L, far / L, length / (2 * L)];
    return (
      (2 *
        tau *
        Math.exp(a + b + half - W / L) *
        scaledSinh(a) *
        scaledSinh(b) *
        scaledSinh(half)) /
      scaledSinh(W / L)
    );
  };
  const before = Math.min(delta, to);
  const behind = Math.max(delta, from);
  return (
    part(W - delta, (from + before) / 2, before - from) +
    part(delta, W - (behind + to) / 2, to - behind)
  );
}
