import type { Constants } from "~/lib/constants";
import type { LitPart } from "~/lib/light";
import { knee } from "~/lib/physics";
import type { Profile, Region } from "~/lib/profile";
import type { SettingsOf } from "~/lib/settings";

import {
  caseInEquilibrium,
  type Equilibrium,
  equilibriumOf,
} from "./equilibrium";
import { ambipolar, type Excess, excessOfLight, velocities } from "./excess";
import type { CrystalCase, CrystalState } from "./state";

type Settings = SettingsOf["crystal"];

export const isVoltage = (U: number) => Math.abs(U) > 1e-6;

export const fieldIn = ({ U, length }: Settings) => U / length;

function lightOn(
  { light, hnu, lamp, length, material }: Settings,
  constants: Constants,
): LitPart | null {
  if (light <= 0) return null;
  const half = (constants.coneCrystal * length) / 2;
  return {
    from: Math.max(0, lamp * length - half),
    to: Math.min(length, lamp * length + half),
    isStrongEnough: material !== "SiO2" && hnu >= constants[`Wg_${material}`],
  };
}

/** Light that creates pairs */
export const isLit = ({ light }: Pick<CrystalState, "light">) =>
  light?.isStrongEnough ?? false;

export const conductivityInTheDark = ({
  material: { q },
  n,
  p,
  mun,
  mup,
}: Pick<Equilibrium, "n" | "p" | "mun" | "mup"> & {
  material: { q: number };
}) => q * (n * mun + p * mup);

type Conduction = Record<"n" | "p" | "mun" | "mup", number>;

const carriesByHoles = ({ n, p, mun, mup }: Conduction) => p * mup > n * mun;

function caseOf(
  equilibrium: Equilibrium,
  light: LitPart | null,
  max: number,
): CrystalCase {
  const { settings, constants, material, n, p, mun, mup } = equilibrium;
  const inEquilibrium = caseInEquilibrium(equilibrium);
  if (inEquilibrium === "insulator") return inEquilibrium;
  if (light && !light.isStrongEnough) return "photonWeak";
  const { thInjection, thSat } = constants;
  if (isVoltage(settings.U)) {
    if (light) return "fieldLight";
    // Of the carriers that carry more of the current
    const [mobility, carrier] = carriesByHoles(equilibrium)
      ? [mup, material.holes]
      : [mun, material.electrons];
    const straight = Math.abs(fieldIn(settings)) * mobility;
    return straight > thSat * knee(carrier) ? "saturation" : "ohm";
  }
  if (light && max >= thInjection * Math.max(n, p)) return "strongInjection";
  if (light && thInjection * max >= Math.min(n, p)) return "weakInjection";
  return inEquilibrium;
}

const regionOf = ({ ND, NA, length, material }: Settings): Region => ({
  kind: material === "SiO2" || ND === NA ? "intrinsic" : ND > NA ? "n" : "p",
  from: 0,
  to: length,
});

/** The bands rise towards the negative pole, as a drawing: always by less than the gap. */
const tilt = (Wg: number, U: number) => 0.6 * Wg * Math.tanh(U / 5);

function profileOf(
  { settings, material, WF, n: n0, p: p0 }: Equilibrium,
  excess: Excess,
  places: ArrayLike<number>,
): Profile {
  const { UT, Wg, NLT, NVT } = material;
  // Apart, for in the cold a quotient of the two may exceed every number.
  const [lnNL, lnNV] = [Math.log(NLT), Math.log(NVT)];
  const E = fieldIn(settings);
  const rise = tilt(Wg, settings.U);
  const on = () => new Float64Array(places.length);
  const profile: Profile = {
    n: on(),
    p: on(),
    WL: on(),
    WV: on(),
    WFn: on(),
    WFp: on(),
    E: on(),
    phi: on(),
  };
  for (let i = 0; i < places.length; i++) {
    const x = places[i];
    const more = excess.at(x);
    const [n, p] = [n0 + more, p0 + more];
    const WV = (rise * x) / settings.length;
    profile.n[i] = n;
    profile.p[i] = p;
    profile.WV[i] = WV;
    profile.WL[i] = WV + Wg;
    profile.WFn[i] = WV + (more > 0 ? Wg - UT * (lnNL - Math.log(n)) : WF);
    profile.WFp[i] = WV + (more > 0 ? UT * (lnNV - Math.log(p)) : WF);
    profile.E[i] = E;
    profile.phi[i] = -E * x;
  }
  return profile;
}

/** The bar with this excess, whether it is the steady one or on its way there */
export function stateWith(
  equilibrium: Equilibrium,
  excess: Excess,
): CrystalState {
  const { settings, constants, material, n, p, mun, mup, tau } = equilibrium;
  const { ND, NA } = settings;
  const { donors, acceptors, WF, levels } = equilibrium;
  const { q, UT, Wg, NLT, NVT, ni } = material;
  const E = fieldIn(settings);
  const { vn, vp } = velocities(equilibrium, E);
  const light = lightOn(settings, constants);
  const isInsulator = NLT === 0;
  const moving = isInsulator
    ? { D: 0, mobility: 0 }
    : ambipolar(equilibrium, E, excess.max);
  const [carryingN, carryingP] = [n + excess.mean, p + excess.mean];
  const majorityShare = ND >= NA ? donors / ND : acceptors / NA;
  return {
    simulation: "crystal",
    settings,
    constants,
    case: caseOf(equilibrium, light, excess.max),
    tau,
    values: {
      UT,
      kT: UT,
      NLT,
      NVT,
      ni,
      n,
      p,
      n0: n,
      p0: p,
      NDp: donors,
      NAm: acceptors,
      WLF: Wg - WF,
      WFV: WF,
      mun,
      mup,
      Dn: UT * mun,
      Dp: UT * mup,
      tau,
      E,
      vn,
      vp,
      dnMean: excess.mean,
      sigma: q * (carryingN * mun + carryingP * mup),
      j: q * (carryingP * vp - carryingN * vn),
    },
    ionised: ND + NA > 0 && !isInsulator ? majorityShare : 1,
    levels,
    light,
    excess: excess.at,
    excessMax: excess.max,
    L: Math.sqrt(moving.D * tau),
    ambipolar: moving.mobility,
    regions: [regionOf(settings)],
    blocks: [],
    profile: (places) => profileOf(equilibrium, excess, places),
  };
}

export function solve(settings: Settings, constants: Constants): CrystalState {
  const equilibrium = equilibriumOf(settings, constants);
  const light = lightOn(settings, constants);
  return stateWith(
    equilibrium,
    excessOfLight(equilibrium, fieldIn(settings), light),
  );
}
