import type { Constants } from "~/lib/constants";
import { isMirrored } from "~/lib/mirror";
import {
  breakdown,
  builtInVoltage,
  type Doped,
  dopedRegion,
  effectiveDoping,
  lifetime,
  type MaterialAt,
  materialAt,
  swapped,
} from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";

/** Emitter, base or collector */
export interface Part extends Doped {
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
  const { UT, q, lnNi, Wg } = material;

  const part = (type: "n" | "p", N: number, W: number): Part => {
    const region = dopedRegion(type, N, W, tau0, material, constants);
    return { ...region, R: W / (q * N * region.mobility.majority) };
  };
  const emitter = part("n", NE, WE);
  const base = part("p", NB, WB);
  const collector = part("n", NC, WC);

  const byHeat = (Math.min(constants.dWB, Wg) / UT) * (1 - T / 300);
  return {
    constants,
    material,
    emitter,
    base,
    collector,
    pE0: Math.exp(2 * lnNi - Math.log(emitter.majority) + byHeat),
    UDBE: builtInVoltage(material, NB, NE),
    UDBC: builtInVoltage(material, NB, NC),
    UBR: breakdown(material, effectiveDoping(NB, NC), constants).UBR,
    tauBE: lifetime(tau0, Math.min(NE, NB), constants),
    tauBC: lifetime(tau0, Math.min(NB, NC), constants),
    R: emitter.R + base.R + collector.R,
  };
}
