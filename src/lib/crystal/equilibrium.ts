import type { Constants } from "~/lib/constants";
import {
  lifetime,
  type MaterialAt,
  materialAt,
  mobility,
  root,
} from "~/lib/physics";
import { remembered } from "~/lib/remembered";
import type { SettingsOf } from "~/lib/settings";

import type { CrystalCase } from "./state";

/** The bar without voltage and light */
export interface Equilibrium {
  settings: SettingsOf["crystal"];
  constants: Constants;
  material: MaterialAt;
  /** W_F − W_V, eV */
  WF: number;
  n: number;
  p: number;
  /** Stay finite where the density is below the smallest number */
  lnN: number;
  lnP: number;
  /** Ionised impurities, cm⁻³ */
  donors: number;
  acceptors: number;
  levels: { donor: number | null; acceptor: number | null };
  mun: number;
  mup: number;
  tau: number;
}

/** ln(e^a + e^b), also where e^a is no number any more */
export const lnSum = (a: number, b: number) => {
  const most = Math.max(a, b);
  return most === -Infinity
    ? most
    : most + Math.log1p(Math.exp(Math.min(a, b) - most));
};

/** One kind of impurities: its level nears the band as the doping grows, and with it its degeneracy shrinks. */
function impurities(N: number, depthAlone: number, g: number, Nion: number) {
  const nearness = Math.max(0, 1 - Math.sqrt(N / Nion));
  const depth = depthAlone * nearness;
  const lnN = Math.log(N);
  const lnG = depth > 0 ? Math.log(g * nearness) : -Infinity;
  return {
    depth: N > 0 && depth > 0 ? depth : null,
    /** ln of the ionised and of the neutral ones; `x`: how far W_F lies beyond the level, in kT */
    ionised: (x: number) => lnN - lnSum(0, lnG + x),
    neutral: (x: number) => lnN + lnG + x - lnSum(0, lnG + x),
  };
}

interface Given {
  settings: SettingsOf["crystal"];
  constants: Constants;
}

/** Voltage and light do not count, so all steps of most processes have the same one. */
const inTheDark = remembered(
  ({ settings: { material, ND, NA, T, tau0 }, constants }: Given) => [
    material,
    ND,
    NA,
    T,
    tau0,
    constants,
  ],
  compute,
);

export const equilibriumOf = (
  settings: SettingsOf["crystal"],
  constants: Constants,
): Equilibrium => ({ ...inTheDark({ settings, constants }), settings });

function compute({
  settings,
  constants,
}: Given): Omit<Equilibrium, "settings"> {
  const { ND, NA, T, tau0 } = settings;
  const { gD, gA, Nion, NL_Si } = constants;
  const of = (base: string) =>
    (constants as Readonly<Record<string, number>>)[
      `${base}_${settings.material}`
    ] ?? 0;
  const material = materialAt(settings.material, T, constants);
  const { UT, Wg, NLT, NVT, electrons, holes } = material;
  // The factor f_N of the densities of states only serves n_i: the levels are filled as without it.
  const donors = impurities(
    ND,
    of("dWD"),
    gD * of("match"),
    (Nion * of("NL")) / NL_Si,
  );
  const acceptors = impurities(
    NA,
    of("dWA"),
    gA * of("match"),
    (Nion * of("NV")) / NL_Si,
  );
  const lnNL = Math.log(NLT);
  const lnNV = Math.log(NVT);

  const at = (WF: number) => {
    const beyondDonors = (WF - Wg + (donors.depth ?? 0)) / UT;
    const beyondAcceptors = ((acceptors.depth ?? 0) - WF) / UT;
    return {
      lnN: lnNL - (Wg - WF) / UT,
      lnP: lnNV - WF / UT,
      lnDonors: donors.ionised(beyondDonors),
      lnAcceptors: acceptors.ionised(beyondAcceptors),
      lnNeutralDonors: () => donors.neutral(beyondDonors),
      lnNeutralAcceptors: () => acceptors.neutral(beyondAcceptors),
    };
  };
  const lnMoreDonors = Math.log(Math.max(0, ND - NA));
  const lnMoreAcceptors = Math.log(Math.max(0, NA - ND));
  // Beside ions that nearly cancel n and p vanish: there the neutral impurities are counted.
  const isBalanced = ND > 0 && NA > 0 && Math.abs(ND - NA) <= 1e-6 * (ND + NA);
  const charge = (WF: number) => {
    const ln = at(WF);
    return isBalanced
      ? lnSum(lnSum(ln.lnP, ln.lnNeutralAcceptors()), lnMoreDonors) -
          lnSum(lnSum(ln.lnN, ln.lnNeutralDonors()), lnMoreAcceptors)
      : lnSum(ln.lnP, ln.lnDonors) - lnSum(ln.lnN, ln.lnAcceptors);
  };

  const hasCarriers = NLT > 0;
  const WF = hasCarriers ? root(charge, -40 * UT, Wg + 40 * UT, 1e-12) : Wg / 2;
  const { lnN, lnP, lnDonors, lnAcceptors } = at(WF);
  const N = ND + NA;
  return {
    constants,
    material,
    WF,
    n: Math.exp(lnN),
    p: Math.exp(lnP),
    lnN,
    lnP,
    donors: hasCarriers ? Math.exp(lnDonors) : 0,
    acceptors: hasCarriers ? Math.exp(lnAcceptors) : 0,
    levels: { donor: donors.depth, acceptor: acceptors.depth },
    mun: mobility(electrons, N),
    mup: mobility(holes, N),
    tau: lifetime(tau0, N, constants),
  };
}

/** What the bar is in the dark and without a voltage */
export function caseInEquilibrium({
  settings: { ND, NA },
  constants: { thCompRel, thCompNi, thIntrinsic, thFreeze },
  material: { NLT, ni },
  n,
  p,
}: Equilibrium): CrystalCase {
  const N = ND + NA;
  const net = Math.abs(ND - NA);
  if (NLT === 0) return "insulator";
  if (ND > 0 && NA > 0 && net < thCompRel * N && N > thCompNi * ni)
    return "compensation";
  if (ni > thIntrinsic * net) return "intrinsic";
  return Math.abs(n - p) < thFreeze * net ? "freezeout" : "exhaustion";
}
