import type { MaterialAt } from "./material";

/** e^(U/U_T) − 1, finite for every U */
export const injection = (U: number, UT: number) =>
  Math.expm1(Math.min(U / UT, 700));

/** U/U_T, but at most what leaves n·p = n_i²·e^(U/U_T) finite: with a small k that is far above e^700. */
export const exponentAt = (
  { lnNi, UT }: Pick<MaterialAt, "lnNi" | "UT">,
  U: number,
) => Math.min(U / UT, 700 - 2 * lnNi);

/** Excess at the edge of a zone with the voltage U across it, however strong the injection is; N: doping there */
export function excessAtEdge(
  material: Pick<MaterialAt, "ni" | "lnNi" | "UT">,
  N: number,
  U: number,
): number {
  const square = material.ni * material.ni;
  const exponent = exponentAt(material, U);
  const more =
    exponent > 700
      ? Math.exp(2 * material.lnNi + exponent)
      : square * Math.expm1(exponent);
  const quarter = (N * N) / 4;
  return (
    more / (Math.sqrt(quarter + square + more) + Math.sqrt(quarter + square))
  );
}

/** A place in a region of width w. A rounding beside its end is the end: 10⁻¹⁶ of the excess would still outnumber the minorities there. */
export const placeIn = (x: number, w: number) => (x > w * (1 - 1e-9) ? w : x);

/** sinh(part)/sinh(whole) for 0 ≤ part ≤ whole, without overflow and without a loss near 0 */
const sinhShare = (part: number, whole: number) =>
  (Math.exp(part - whole) * Math.expm1(-2 * part)) / Math.expm1(-2 * whole);

/** Excess at x in a region of width w between c1 at 0 and c2 at w */
export const excessAlong = (
  x: number,
  c1: number,
  c2: number,
  w: number,
  L: number,
) => c1 * sinhShare((w - x) / L, w / L) + c2 * sinhShare(x / L, w / L);

/** −dc/dx of that excess at 0 */
export const slopeAtStart = (c1: number, c2: number, w: number, L: number) =>
  ((c1 - c2) / Math.sinh(w / L) + c1 * Math.tanh(w / (2 * L))) / L;

/** −dc/dx of that excess at w */
export const slopeAtEnd = (c1: number, c2: number, w: number, L: number) =>
  ((c1 - c2) / Math.sinh(w / L) - c2 * Math.tanh(w / (2 * L))) / L;

/** What stands for L in a region of width w: w itself if it is short */
export const effectiveLength = (w: number, L: number) => L * Math.tanh(w / L);

export const debyeLength = (
  { eps, UT, q }: Pick<MaterialAt, "eps" | "UT" | "q">,
  N: number,
) => Math.sqrt((eps * UT) / (q * N));

/**
 * Width across which minorities diffuse between a zone and a contact: w is what is left of the
 * region of width W, `room` its width without another zone. Its least keeps a nearly depleted
 * region from carrying a current that soars and then falls.
 */
export const diffusionWidth = (w: number, W: number, LD: number, room = W) =>
  Math.max(Math.min(w, room - LD), Math.min(W, 2 * LD));
