import { majorities, type MaterialAt } from "./material";
import { debyeLength, diffusionWidth, effectiveLength } from "./minorities";
import { diffusionLength, mobility } from "./transport";

/** A region with one kind of doping, whatever the voltages are; its minorities carry the current of a junction. */
export interface Doped {
  N: number;
  width: number;
  /** In equilibrium, cm⁻³ */
  majority: number;
  minority: number;
  lnMinority: number;
  mobility: { majority: number; minority: number };
  /** Of the minorities */
  D: number;
  L: number;
  debye: number;
}

export function dopedRegion(
  type: "n" | "p",
  N: number,
  width: number,
  tau0: number,
  material: MaterialAt,
): Doped {
  const { ni, lnNi, UT, electrons, holes } = material;
  const [more, fewer] = type === "n" ? [electrons, holes] : [holes, electrons];
  const majority = majorities(N, ni);
  const lnMinority = 2 * lnNi - Math.log(majority);
  const ofMinority = mobility(fewer, N);
  const D = UT * ofMinority;
  return {
    N,
    width,
    majority,
    minority: Math.exp(lnMinority),
    lnMinority,
    mobility: { majority: mobility(more, N), minority: ofMinority },
    D,
    L: diffusionLength(D, tau0),
    debye: debyeLength(material, N),
  };
}

/** Where so much of a region is neutral: the width in which its minorities diffuse, and what stands for L in it */
export function diffusionIn({ width, debye, L }: Doped, neutral: number) {
  const diffusing = diffusionWidth(neutral, width, debye);
  return { diffusing, LEff: effectiveLength(diffusing, L) };
}
