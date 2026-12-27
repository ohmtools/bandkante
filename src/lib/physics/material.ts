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

const BASES = [
  ...["Wg", "epsr", "match", "NL", "NV", "vsat", "vTop"],
  ...["muMaxN", "muMinN", "NrefN", "aN"],
  ...["muMaxP", "muMinP", "NrefP", "aP"],
];

/** To join the names anew each time would take most of the time of `materialAt`. */
const KEYS = Object.fromEntries(
  ["Si", "Ge", "GaAs", "GaN", "AlN", "SiO2"].map((material) => [
    material,
    Object.fromEntries(BASES.map((base) => [base, `${base}_${material}`])),
  ]),
);

export function materialAt(
  material: Material,
  T: number,
  constants: Constants,
): MaterialAt {
  const keys = KEYS[material];
  const of = (base: string) =>
    (constants as Readonly<Record<string, number>>)[keys[base]] ?? 0;
  const { q, k, eps0, expLattice, expImpurity, Nimp, bN, bP, bTop } = constants;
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
    electrons: {
      muMax: of("muMaxN"),
      muMin: of("muMinN"),
      Nref: of("NrefN"),
      alpha: of("aN"),
      lattice,
      impurities,
      Nimp,
      vsat,
      b: bN,
      ...(of("vTop") > 0 && { top: { straight: of("vTop"), b: bTop } }),
    },
    holes: {
      muMax: of("muMaxP"),
      muMin: of("muMinP"),
      Nref: of("NrefP"),
      alpha: of("aP"),
      lattice,
      impurities,
      Nimp,
      vsat,
      b: bP,
    },
  };
}

/** Electrons and holes swapped: in it a pnp is an npn, a pFET an nFET. */
export const swapped = (material: MaterialAt): MaterialAt => ({
  ...material,
  NLT: material.NVT,
  NVT: material.NLT,
  electrons: material.holes,
  holes: material.electrons,
});

/** Density of the majorities with full ionisation; N = |N_D − N_A| */
export const majorities = (N: number, ni: number) =>
  N / 2 + Math.sqrt((N / 2) ** 2 + ni ** 2);

export const minorities = (N: number, ni: number) =>
  ni === 0 ? 0 : ni * (ni / majorities(N, ni));
