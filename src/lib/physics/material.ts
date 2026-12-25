import type { Constants } from "~/lib/constants";
import type { Material } from "~/lib/settings";

import type { Carrier } from "./transport";

/** A material at one temperature. What it lacks is 0: carriers in SiO₂, ε in AlN. */
export interface MaterialAt {
  T: number;
  q: number;
  /** V, and kT in eV */
  UT: number;
  Wg: number;
  /** ε₀·ε_r */
  eps: number;
  NLT: number;
  NVT: number;
  /** Stays finite where n_i is below the smallest number */
  lnNi: number;
  ni: number;
  electrons: Carrier;
  holes: Carrier;
}

export function materialAt(
  material: Material,
  T: number,
  constants: Constants,
): MaterialAt {
  const of = (base: string) =>
    (constants as Readonly<Record<string, number>>)[`${base}_${material}`] ?? 0;
  const { q, k, eps0, expLattice, expImpurity, bN, bP } = constants;
  const heat = T / 300;
  const UT = (k * T) / q;
  const Wg = of("Wg");
  const states = of("match") * heat ** 1.5;
  const NLT = states * of("NL");
  const NVT = states * of("NV");
  const lnNi = (Math.log(NLT) + Math.log(NVT) - Wg / UT) / 2;

  const lattice = heat ** expLattice;
  const impurities = heat ** -expImpurity;
  const vsat = of("vsat");
  const carrier = (letter: "N" | "P", b: number): Carrier => ({
    muMax: of(`muMax${letter}`),
    muMin: of(`muMin${letter}`),
    Nref: of(`Nref${letter}`),
    alpha: of(`a${letter}`),
    lattice,
    impurities,
    vsat,
    b,
  });
  return {
    T,
    q,
    UT,
    Wg,
    eps: eps0 * of("epsr"),
    NLT,
    NVT,
    lnNi,
    ni: Math.exp(lnNi),
    electrons: carrier("N", bN),
    holes: carrier("P", bP),
  };
}

/** Density of the majorities with full ionisation; N = |N_D − N_A| */
export const majorities = (N: number, ni: number) =>
  N / 2 + Math.sqrt((N / 2) ** 2 + ni ** 2);

export const minorities = (N: number, ni: number) =>
  ni === 0 ? 0 : ni * (ni / majorities(N, ni));
