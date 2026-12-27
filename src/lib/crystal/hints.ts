import type { Limit, Mark } from "~/lib/device";
import { isLit } from "~/lib/light";
import { remembered } from "~/lib/remembered";

import { caseInEquilibrium, equilibriumOf } from "./equilibrium";
import { carriesByHoles, conductivityInTheDark, isVoltage } from "./solve";
import type { CrystalState } from "./state";

export type CrystalHint =
  | "electronHole"
  | "shortSample"
  | "longSample"
  | "lifetime"
  | "minorities"
  | "ptc"
  | "ntc"
  | "scattering"
  | "fermiEdge";

/** They hold for nearly every setting, so they come last on the card. */
const GENERAL: readonly CrystalHint[] = ["minorities", "ptc", "ntc"];

export function hints(state: CrystalState): readonly CrystalHint[] {
  const { settings, constants, values, L } = state;
  const { length, lamp, T, U } = settings;
  const { thShort, thLong, thMinor, thFermiEdge } = constants;
  if (state.case === "insulator") return [];

  const equilibriumAt = (kelvins: number) =>
    equilibriumOf({ ...settings, T: kelvins }, constants);
  const [here, colder, warmer] = [T, T - 5, T + 5].map(equilibriumAt);
  const lit = isLit(state);
  const behindLight = length * Math.max(lamp, 1 - lamp);
  const isPtc = conductivityInTheDark(warmer) < conductivityInTheDark(colder);
  const carrier = carriesByHoles(here) ? "mup" : "mun";

  const all: [CrystalHint, boolean][] = [
    ["electronHole", isVoltage(U)],
    ["shortSample", lit && !isVoltage(U) && behindLight < thShort * L],
    ["longSample", lit && !isVoltage(U) && behindLight > thLong * L],
    ["lifetime", lit],
    [
      "minorities",
      !lit &&
        caseInEquilibrium(here) !== "intrinsic" &&
        Math.min(here.n, here.p) < thMinor * (values.ni ?? 0),
    ],
    ["ptc", isPtc],
    ["ntc", !isPtc],
    ["scattering", warmer[carrier] > colder[carrier]],
    ["fermiEdge", T < thFermiEdge],
  ];
  return all.filter(([, holds]) => holds).map(([hint]) => hint);
}

export function hintsOnCard(state: CrystalState): readonly CrystalHint[] {
  const all = hints(state);
  const isGeneral = (hint: CrystalHint) => GENERAL.includes(hint);
  return [
    ...all.filter((hint) => !isGeneral(hint)),
    ...all.filter(isGeneral),
  ].slice(0, 2);
}

export function limits({
  values: { j = NaN, sigma = NaN },
  constants: { jMax },
}: CrystalState): readonly Limit[] {
  if (!Number.isFinite(j) || !Number.isFinite(sigma)) return ["solver"];
  return Math.abs(j) > jMax ? ["current"] : [];
}

const COLDEST = 50;
const HOTTEST = 800;

/** Where the thermometer leaves freeze-out, and where it reaches intrinsic conduction */
export const marks = remembered(
  ({ settings: { material, ND, NA }, constants }: CrystalState) => [
    material,
    ND,
    NA,
    constants,
  ],
  marksOf,
);

function marksOf({
  settings,
  constants,
}: CrystalState): readonly Mark<"crystal">[] {
  const at = (name: string, isThere: (inEquilibrium: string) => boolean) => {
    for (let T = COLDEST; T <= HOTTEST; T += 5) {
      const here = caseInEquilibrium(
        equilibriumOf({ ...settings, T }, constants),
      );
      if (here === "insulator") return [];
      if (isThere(here))
        return T > COLDEST ? [{ parameter: "T" as const, name, value: T }] : [];
    }
    return [];
  };
  return [
    ...at("freezeEnd", (here) => here !== "freezeout" && here !== "intrinsic"),
    ...at("intrinsicStart", (here) => here === "intrinsic"),
  ];
}
