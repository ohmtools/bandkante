import type { Constants } from "~/lib/constants";
import {
  breakdown,
  builtInVoltage,
  type Carrier,
  debyeLength,
  diffusionLength,
  effectiveDoping,
  lifetime,
  majorities,
  type MaterialAt,
  materialAt,
  minorities,
  mobility,
} from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";

/** Emitter, base or collector, whatever the voltages are */
export interface Part {
  N: number;
  W: number;
  majorities: number;
  minorities: number;
  /** Of the minorities */
  D: number;
  tau: number;
  L: number;
  /** Debye length */
  LD: number;
  /** Bulk resistance of the whole region, Ω·cm² */
  R: number;
}

/** A transistor without its voltages, counted as an npn: in a pnp the carriers swap how they move. */
export interface Transistor {
  constants: Constants;
  material: MaterialAt;
  emitter: Part;
  base: Part;
  collector: Part;
  /** Minorities of the emitter in equilibrium, with its narrowed gap */
  pE0: number;
  UDBE: number;
  UDBC: number;
  UBR: number;
  /** Lifetimes in the two depletion zones */
  tauBE: number;
  tauBC: number;
  R: number;
}

export function transistorOf(
  settings: SettingsOf["bipolar"],
  constants: Constants,
): Transistor {
  const { type, NE, WE, NB, WB, NC, WC, tau0, T } = settings;
  const material = materialAt("Si", T, constants);
  const { UT, q, ni, lnNi, Wg, electrons, holes } = material;
  const [n, p] = type === "npn" ? [electrons, holes] : [holes, electrons];

  const part = (N: number, W: number, more: Carrier, fewer: Carrier): Part => {
    const D = UT * mobility(fewer, N);
    const tau = lifetime(tau0, N, constants);
    return {
      N,
      W,
      majorities: majorities(N, ni),
      minorities: minorities(N, ni),
      D,
      tau,
      L: diffusionLength(D, tau),
      LD: debyeLength(material, N),
      R: W / (q * N * mobility(more, N)),
    };
  };
  const emitter = part(NE, WE, n, p);
  const base = part(NB, WB, p, n);
  const collector = part(NC, WC, n, p);

  const { dWgBGN, NBGN } = constants;
  const narrowing = NE > NBGN ? Math.min(dWgBGN * Math.log(NE / NBGN), Wg) : 0;
  return {
    constants,
    material,
    emitter,
    base,
    collector,
    pE0: Math.exp(2 * lnNi - Math.log(emitter.majorities) + narrowing / UT),
    UDBE: builtInVoltage(material, NB, NE),
    UDBC: builtInVoltage(material, NB, NC),
    UBR: breakdown(material, effectiveDoping(NB, NC), constants).UBR,
    tauBE: lifetime(tau0, Math.min(NE, NB), constants),
    tauBC: lifetime(tau0, Math.min(NB, NC), constants),
    R: emitter.R + base.R + collector.R,
  };
}
