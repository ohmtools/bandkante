import type { Constants } from "~/lib/constants";
import type { MaterialAt } from "~/lib/physics";

/** The w with w + ln w = x */
function lambert(x: number): number {
  let lnW = x < 1 ? x : Math.log(x);
  for (let i = 0; i < 20; i++) {
    const w = Math.exp(lnW);
    const step = (w + lnW - x) / (w + 1);
    lnW -= step;
    if (Math.abs(step) <= 1e-15 * Math.abs(lnW)) break;
  }
  return Math.exp(lnW);
}

/** The junction between a well and the substrate: current in A at the voltage U; `mu` of the minorities */
export function substrateDiode(
  { UT, lnNi }: Pick<MaterialAt, "UT" | "lnNi">,
  mu: number,
  NA: number,
  { q, AD, tauB, RB }: Constants,
): (U: number) => number {
  const lnIs = Math.log((q * AD * Math.sqrt((UT * mu) / tauB)) / NA) + 2 * lnNi;
  const Is = Math.exp(lnIs);
  const perUT = RB / UT;
  return (U) =>
    U <= 0
      ? Is * Math.expm1(U / UT)
      : lambert(lnIs + Math.log(perUT) + U / UT + Is * perUT) / perUT - Is;
}
