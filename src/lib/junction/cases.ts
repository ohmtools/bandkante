import type { Limit } from "~/lib/device";
import { isLit } from "~/lib/light";
import { effectiveDoping, materialAt } from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";

import type { JunctionCase, JunctionState } from "./state";
import type { Operation } from "./steady";

export type JunctionHint =
  | "reverseGen"
  | "reverseDiff"
  | "led"
  | "heat"
  | "asymmetric"
  | "capForward"
  | "capReverse"
  | "shortRegion"
  | "longRegion"
  | "temperature";

/** Direct semiconductors: what recombines gives light, in the others only heat. */
export const givesLight = ({ material }: SettingsOf["junction"]) =>
  material === "GaAs" || material === "GaN";

/** The first that applies */
export function caseOf({
  junction,
  point,
  isRunaway,
}: Operation): JunctionCase {
  const { settings, constants, p, lit } = junction;
  const { material, NA, ND, T, U } = settings;
  const { thVanish, thEq, thTunnelN, thStrong } = constants;
  const { isAvalanche, UBR } = junction.breakdown;
  const { n, jRLZ, jT, j } = point;
  const hasPairs = isLit({ light: lit });
  const injected = (point.p?.j ?? 0) + n.j;
  const isTunnel = p !== null && Math.abs(jT) > Math.abs(injected + jRLZ);
  const isStrong =
    n.excess > thStrong * ND ||
    (point.p !== null && point.p.excess > thStrong * NA);
  const { ni } =
    T === junction.material.T
      ? junction.material
      : materialAt(material, T, constants);

  if (ni > thVanish * (p ? Math.min(NA, ND) : ND)) return "vanish";
  if (isRunaway) return "thermal";
  if (U < -UBR * (1 - 1e-4)) return isAvalanche ? "avalanche" : "zener";
  if (hasPairs && U <= 0) return "photodiode";
  if (hasPairs && j < 0) return "solar";
  if (Math.abs(U) <= thEq) return "equilibrium";
  if (U < 0) {
    // With less doping so little tunnels that the diode still blocks.
    const isOpen = isTunnel && effectiveDoping(NA, ND) > thTunnelN;
    return isOpen ? "zener" : "reverse";
  }
  if (isTunnel) return "tunnel";
  if (!p) return "schottky";
  if (isStrong) return "strong";
  return jRLZ > injected ? "recombination" : "ideal";
}

/** In forward the bulk takes so much of the voltage that the current grows less than half as steeply as at the zone. */
export function isFlattened(
  state: Pick<JunctionState, "case" | "R" | "values">,
): boolean {
  const { j = 0, UT = 0 } = state.values;
  // So many U_T of voltage take the current e times as high.
  const steepness = ["recombination", "strong"].includes(state.case) ? 2 : 1;
  return state.R * j > steepness * UT;
}

/** All that apply, in their order */
export function hints(state: JunctionState): readonly JunctionHint[] {
  const { settings, constants, values, regions, jn } = state;
  const { NA, ND, U, T, metal } = settings;
  const { thEq, thAsym, thShort, thLong, thTempDev } = constants;
  const isP = !metal && NA < ND;
  const weaker = isP ? regions[0] : regions[regions.length - 1];
  const width = weaker.to - weaker.from;
  const L = (isP ? values.Ln : values.Lp)!;
  const isReverse = state.case === "reverse" || state.case === "photodiode";
  const generated = Math.abs(values.jRLZ!);
  const diffused = Math.abs(jn + values.jpS!);
  // The avalanche, the Zener effect, the tunnel current and the photocurrent grow in other ways.
  const others = Math.abs(values.jBR! + values.jT! + values.jph!);
  /** What a voltage injects into a side, but for what both have in common */
  const injected = (D = 0, LEff = 1, majority = 1) => D / LEff / majority;
  const intoP = injected(values.Dn, values.LnEff, values.pp0);
  const intoN = injected(values.Dp, values.LpEff, values.nn0);
  const isMoreIntoWeaker = isP ? intoP > intoN : intoN > intoP;
  const doesGlow = U > thEq && state.case !== "tunnel";
  // Light puts pairs of its own all along a region: neither a straight line nor a decay from the zone.
  const isOfZone = !isLit(state);

  const holds: Record<JunctionHint, boolean> = {
    reverseGen: !metal && isReverse && generated > diffused + others,
    reverseDiff: !metal && isReverse && diffused > generated + others,
    led: !metal && doesGlow && givesLight(settings),
    heat: !metal && doesGlow && !givesLight(settings),
    // At a contact the zone goes on in the other side.
    asymmetric:
      !metal &&
      Math.max(NA / ND, ND / NA) >= thAsym &&
      !state.isAtContact &&
      isMoreIntoWeaker,
    // Beyond, C_D hardly grows exponentially with the voltage any more.
    capForward:
      !metal && U > thEq && values.CD! > values.Cs! && !isFlattened(state),
    capReverse: !metal && U < -thEq,
    shortRegion: !metal && isOfZone && width < thShort * L,
    longRegion: isOfZone && width > thLong * L,
    temperature: Math.abs(T - 300) > thTempDev && state.case !== "thermal",
  };
  return (Object.keys(holds) as JunctionHint[]).filter((hint) => holds[hint]);
}

/** Those that hold nearly always come last. */
export function hintsOnCard(state: JunctionState): readonly JunctionHint[] {
  const all = hints(state);
  const isUsual = (hint: JunctionHint) =>
    hint === "heat" || hint === "asymmetric";
  return [
    ...all.filter((hint) => !isUsual(hint)),
    ...all.filter(isUsual),
  ].slice(0, 2);
}

export function limits({
  values: { j, Uj, w },
  constants,
}: JunctionState): readonly Limit[] {
  if (![j, Uj, w].every(Number.isFinite)) return ["solver"];
  return Math.abs(j!) > constants.jMax ? ["current"] : [];
}
