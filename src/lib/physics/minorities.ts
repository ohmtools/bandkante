import { majorities, type MaterialAt } from "./material";

/** e^(U/U_T) − 1, finite for every U */
export const injection = (U: number, UT: number) =>
  Math.expm1(Math.min(U / UT, 700));

/** U/U_T, but at most what leaves n·p = n_i²·e^(U/U_T) finite: with a small k that is far above e^700. */
export const exponentAt = (
  { lnNi, UT }: Pick<MaterialAt, "lnNi" | "UT">,
  U: number,
) => Math.min(U / UT, 700 - 2 * lnNi);

/**
 * The minorities at the edge of a zone with the voltage U across it, in a region with the doping N:
 * n_i²/N·e^(U/U_T) (p. 127) where they are fewer than N, n_i·e^(U/2U_T) (p. 139) where they are more.
 */
export function atEdge(
  { ni, lnNi, UT }: Pick<MaterialAt, "ni" | "lnNi" | "UT">,
  N: number,
  U: number,
) {
  const majority = majorities(N, ni);
  const lnMinority = 2 * lnNi - Math.log(majority);
  const exponent = exponentAt({ lnNi, UT }, U);
  const ideal =
    // There −1 is less than a rounding, and n_i² may be too small for a number.
    exponent > 40
      ? Math.exp(lnMinority + exponent)
      : ((ni * ni) / majority) * Math.expm1(exponent);
  const share = ideal / majority;
  const isForward = share > 0;
  const bend = isForward ? 1 / Math.sqrt(Math.hypot(1, share)) : 1;
  const strength = isForward ? share / Math.hypot(1, share) : 0;
  return {
    excess: ideal * bend,
    /** ln of all of them, finite however few they are */
    lnDensity:
      lnMinority +
      exponent +
      Math.log(bend + (isForward ? (1 - bend) * Math.exp(-exponent) : 0)),
    /** d(excess)/dU over n_i²·e^(U/U_T)/U_T, which would be lost to rounding deep in reverse */
    steepness: (bend * (1 - strength ** 2 / 2)) / majority,
  };
}

/** Excess of the minorities at the edge of a zone with the voltage U across it; N: doping there */
export const excessAtEdge = (
  material: Pick<MaterialAt, "ni" | "lnNi" | "UT">,
  N: number,
  U: number,
) => atEdge(material, N, U).excess;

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
