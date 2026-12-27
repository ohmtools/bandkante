import type { Constants } from "~/lib/constants";
import { isMirrored } from "~/lib/mirror";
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
  swapped,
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

/** A transistor without its voltages, counted as an npn */
export interface Transistor {
  constants: Constants;
  material: MaterialAt;
  emitter: Part;
  base: Part;
  collector: Part;
  /** Minorities of the emitter in equilibrium, as they rise with T so that B rises, too (p. 218) */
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
  const { NE, WE, NB, WB, NC, WC, tau0, T } = settings;
  const silicon = materialAt("Si", T, constants);
  const material = isMirrored(settings) ? swapped(silicon) : silicon;
  const { UT, q, ni, lnNi, Wg, electrons, holes } = material;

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
  const emitter = part(NE, WE, electrons, holes);
  const base = part(NB, WB, holes, electrons);
  const collector = part(NC, WC, electrons, holes);

  const byHeat = (Math.min(constants.dWB, Wg) / UT) * (1 - T / 300);
  return {
    constants,
    material,
    emitter,
    base,
    collector,
    pE0: Math.exp(2 * lnNi - Math.log(emitter.majorities) + byHeat),
    UDBE: builtInVoltage(material, NB, NE),
    UDBC: builtInVoltage(material, NB, NC),
    UBR: breakdown(material, effectiveDoping(NB, NC), constants).UBR,
    tauBE: lifetime(tau0, Math.min(NE, NB), constants),
    tauBC: lifetime(tau0, Math.min(NB, NC), constants),
    R: emitter.R + base.R + collector.R,
  };
}
