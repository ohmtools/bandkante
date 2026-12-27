import type { Constants } from "~/lib/constants";
import { isMirrored } from "~/lib/mirror";
import {
  majorities,
  type MaterialAt,
  materialAt,
  mobility,
  swapped,
} from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";

import { substrateDiode } from "./diode";
import { voltageFor } from "./surface";

export type Settings = SettingsOf["mosfet"];
export type Voltages = Pick<Settings, "UGS" | "UDS" | "UBS">;

/** Of the channel, cm: currents and capacitances are those of 1 µm. */
const WIDTH = 1e-4;

/** All that no voltage changes, as an nFET; the silicon is that of T, swapped for a pFET. */
export interface Transistor extends MaterialAt {
  NA: number;
  L: number;
  /** C′_ox, F/cm², and C_ox, F */
  Cox: number;
  CoxTotal: number;
  /** Fermi potential of the substrate; the threshold takes that of 300 K, `cT` holds its fall with T */
  phib: number;
  phib300: number;
  gamma: number;
  sigma: number;
  Ut0: number;
  UFB: number;
  /** What the channel doping takes from the threshold, V */
  byChannelDoping: number;
  /** Of the channel, cm²/(V·s) */
  mu: number;
  K: number;
  lambda: number;
  threshold(UBS: number, UDS: number): number;
  /** m: below the threshold the current falls by a decade every m·U_T·ln 10. */
  subthresholdFactor(UBS: number): number;
  /** Current of a well's junction to the substrate, A */
  diode(U: number): number;
}

const fermiPotential = ({ UT, ni, lnNi }: MaterialAt, NA: number) =>
  Math.max(0, UT * (Math.log(majorities(NA, ni)) - lnNi));

export function transistorOf(
  settings: Settings,
  constants: Constants,
): Transistor {
  const { NA, NK, dox, L, T } = settings;
  const { q, eps0, epsr_SiO2, PhiMH, dK, sigma0, Lsigma, cT } = constants;
  const { mIf, Umin, muChN, muChP, expCh, lambdaL } = constants;
  const isPfet = isMirrored(settings);
  const silicon = materialAt("Si", T, constants);
  const material = isPfet ? swapped(silicon) : silicon;
  const { UT, eps } = material;

  const Cox = (eps0 * epsr_SiO2) / dox;
  const phib = fermiPotential(material, NA);
  const phib300 = fermiPotential(materialAt("Si", 300, constants), NA);
  const gamma = Math.sqrt(2 * q * eps * NA) / Cox;
  const sigma = sigma0 * Math.exp(-L / Lsigma);
  const byChannelDoping = (q * NK * dK) / Cox;

  const rootAt = (UBS: number) => Math.sqrt(Math.max(2 * phib300 - UBS, Umin));
  const rootOfUt0 = Math.sqrt(2 * phib300);
  const Ut0 = PhiMH + phib300 + gamma * rootOfUt0 - byChannelDoping;
  const threshold = (UBS: number, UDS: number) =>
    Ut0 + gamma * (rootAt(UBS) - rootOfUt0) - sigma * UDS + cT * (T - 300);

  const mu = (isPfet ? muChP : muChN) * (T / 300) ** -expCh;
  return {
    ...material,
    NA,
    L,
    Cox,
    CoxTotal: Cox * WIDTH * L,
    phib,
    phib300,
    gamma,
    sigma,
    Ut0,
    // Such that ψ_s is 2φ_b at the threshold: picture, case and current never contradict each other.
    UFB: threshold(0, 0) - voltageFor(2 * phib, 2 * phib, { UT, gamma }),
    byChannelDoping,
    mu,
    K: (mu * Cox * WIDTH) / L,
    lambda: lambdaL / L,
    threshold,
    subthresholdFactor: (UBS) => 1 + gamma / (2 * rootAt(UBS)) + mIf,
    diode: substrateDiode(
      material,
      mobility(material.electrons, NA),
      NA,
      constants,
    ),
  };
}
