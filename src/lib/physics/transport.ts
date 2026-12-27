import type { Constants } from "~/lib/constants";

/** What decides how one kind of carriers moves at one temperature */
export interface Carrier {
  muMax: number;
  muMin: number;
  Nref: number;
  alpha: number;
  /** How much stronger than at 300 K the lattice and a great many impurities scatter */
  lattice: number;
  impurities: number;
  /** Of so many impurities only half scatter in another way than at 300 K, of few none. */
  Nimp: number;
  vsat: number;
  b: number;
  /** Of electrons that get slower again, as in GaAs: near which µ·E they are fastest, and how sharply */
  top?: { straight: number; b: number };
}

/** cm²/(V·s), N: all impurities */
export function mobility(carrier: Carrier, N: number): number {
  const { muMax, muMin, Nref, alpha, lattice, impurities, Nimp } = carrier;
  if (muMax === 0) return 0;
  const at300K = muMin + (muMax - muMin) / (1 + (N / Nref) ** alpha);
  const byImpurities = Math.max(0, 1 / at300K - 1 / muMax);
  const overT = 1 + (impurities - 1) / (1 + Nimp / N);
  return 1 / (lattice / muMax + byImpurities * overT);
}

/** cm/s, with the sign of E; `mu` is the mobility in a small field */
export function velocity(
  { vsat, b, top }: Carrier,
  mu: number,
  E: number,
): number {
  const straight = mu * E;
  if (straight === 0) return 0;
  if (!top) return straight / (1 + (Math.abs(straight) / vsat) ** b) ** (1 / b);
  // A share of the electrons, the greater the stronger the field, moves with v_sat only.
  const slow = (Math.abs(straight) / top.straight) ** top.b;
  return straight / (1 + slow) + (Math.sign(straight) * vsat) / (1 + 1 / slow);
}

/** cm/s: with µ·E well below it, the velocity grows straight with the field. */
export const knee = ({ vsat, top }: Carrier) => top?.straight ?? vsat;

/** N: all impurities */
export const lifetime = (tau0: number, N: number, { Ntau }: Constants) =>
  tau0 / (1 + N / Ntau);

export const diffusionLength = (D: number, tau: number) => Math.sqrt(D * tau);
