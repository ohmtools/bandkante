import type { Constants } from "~/lib/constants";
import {
  type Breakdown,
  breakdown,
  builtInVoltage,
  diffusionIn,
  type Doped,
  dopedRegion,
  effectiveDoping,
  excessAtEdge,
  injection,
  LEAST_BARRIER,
  type MaterialAt,
  materialAt,
  type Zone,
  zoneAtMetal,
  zoneBetween,
  zoneCurrent,
} from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";

import {
  collectedFrom,
  type Lit,
  litBy,
  shareLight,
  type Stretch,
} from "./light";

/** All that does not depend on the voltage: the junction at one temperature */
export interface Junction {
  settings: SettingsOf["junction"];
  constants: Constants;
  material: MaterialAt;
  /** null: a metal */
  p: Doped | null;
  n: Doped;
  /** The one with the lower doping */
  weaker: Doped;
  UD: number;
  breakdown: Breakdown;
  /** Height of the hump of the tunnel current, A/cm² */
  jP: number;
  /** Prefactor of the current over the barrier of a metal, A/cm² */
  jMetal: number;
  lit: Lit | null;
}

/** The neutral part of a region beside the zone */
export interface Neutral {
  width: number;
  /** The width in which minorities diffuse, and what stands for L in it */
  diffusing: number;
  LEff: number;
  /** Excess of the minorities at the edge of the zone, cm⁻³ */
  excess: number;
  j: number;
  /** Of the pairs of the light that reach the zone from here */
  jph: number;
}

/** The junction with one voltage across it */
export interface Point {
  Uj: number;
  zone: Zone;
  p: Neutral | null;
  n: Neutral;
  jTh: number;
  jRLZ: number;
  jT: number;
  /** Of the pairs that light creates in the zone, and of all that reach it */
  jphZone: number;
  jph: number;
  jBR: number;
  /** All of them */
  j: number;
}

/** Of each region as much stays neutral, at least. */
const LEAST_NEUTRAL = 0.01;
/** Without any carrier to multiply the avalanche starts from this, A/cm². */
const LEAST_CURRENT = 1e-30;

export function junctionAt(
  settings: SettingsOf["junction"],
  constants: Constants,
  T: number,
): Junction {
  const { NA, ND, Wp, Wn, tau0, metal } = settings;
  const material = materialAt(settings.material, T, constants);
  const { UT, NLT } = material;
  const p = metal ? null : dopedRegion("p", NA, Wp, tau0, material, constants);
  const n = dopedRegion("n", ND, Wn, tau0, material, constants);
  const PhiB = constants[`PhiB_${settings.material}`];
  const Neff = metal ? ND : effectiveDoping(NA, ND);
  const { jP0, kTunnel, NTunnel } = constants;
  return {
    settings,
    constants,
    material,
    p,
    n,
    weaker: p && NA < ND ? p : n,
    UD: metal
      ? Math.max(PhiB - UT * Math.log(NLT / n.majority), LEAST_BARRIER)
      : builtInVoltage(material, NA, ND),
    breakdown: breakdown(material, Neff, constants),
    jP: metal ? 0 : jP0 * Math.exp(-kTunnel * (Math.sqrt(NTunnel / Neff) - 1)),
    jMetal: metal
      ? constants[`Astar_${settings.material}`] * T ** 2 * Math.exp(-PhiB / UT)
      : 0,
    lit: litBy(settings, constants, material.Wg),
  };
}

function neutralPart(
  { material, lit }: Junction,
  region: Doped,
  taken: number,
  Uj: number,
  stretch: Stretch | undefined,
): Neutral {
  const { D, L } = region;
  const width = region.width - taken;
  const { diffusing, LEff } = diffusionIn(region, width);
  const excess = excessAtEdge(material, region.N, Uj);
  return {
    width,
    diffusing,
    LEff,
    excess,
    j: (material.q * D * excess) / LEff,
    jph:
      lit && stretch
        ? -material.q * lit.g * collectedFrom(stretch, width, L)
        : 0,
  };
}

/** Tangent at 0 V in reverse: the bands overlap there without a voltage, too. */
const tunnelCurrent = (jP: number, U: number, { UP, xT }: Constants) => {
  const u = U / UP;
  const hump = u * Math.exp(1 - Math.max(0, u));
  return jP * (u > 1 ? hump ** xT : hump);
};

/** Counted positive; endless from U_BR on in the avalanche */
function breakdownCurrent(
  { breakdown: { UBR, isAvalanche }, constants }: Junction,
  U: number,
  current: number,
) {
  const { expAval, jZener, UsZener } = constants;
  if (isAvalanche) {
    const share = (U / UBR) ** expAval;
    const more = share < 1 ? share / (1 - share) : Infinity;
    return more * Math.max(Math.abs(current), LEAST_CURRENT);
  }
  return -jZener * Math.exp((U - UBR) / UsZener) * Math.expm1(-U / UsZener);
}

/** What the avalanche multiplies and what heats a junction in reverse */
export const thermalCurrent = ({
  p,
  n,
  jTh,
  jRLZ,
}: Pick<Point, "p" | "n" | "jTh" | "jRLZ">) => (p?.j ?? 0) + n.j + jTh + jRLZ;

/** The one model of all: steady states, curves and processes ask it for the voltage across the junction. */
export function pointAt(junction: Junction, Uj: number): Point {
  const { constants, material, UD, weaker, lit } = junction;
  const sideOf = ({ N, width }: Doped) => ({
    N,
    room: (1 - LEAST_NEUTRAL) * width,
  });
  const zone = junction.p
    ? zoneBetween(material, UD - Uj, sideOf(junction.p), sideOf(junction.n))
    : zoneAtMetal(material, UD - Uj, sideOf(junction.n));
  const { Wp, Wn } = junction.settings;
  const lights = lit?.g
    ? shareLight(lit, Wp - zone.wa, Wp + zone.wb, Wp + Wn)
    : undefined;
  const p =
    junction.p && neutralPart(junction, junction.p, zone.wa, Uj, lights?.p);
  const n = neutralPart(junction, junction.n, zone.wb, Uj, lights?.n);

  const jTh = junction.jMetal * injection(Uj, material.UT);
  const jRLZ = zoneCurrent(material, zone.w, weaker.tau, Uj);
  const jT = tunnelCurrent(junction.jP, Uj, constants);
  const thermal = thermalCurrent({ p, n, jTh, jRLZ });
  const jBR = Uj < 0 ? -breakdownCurrent(junction, -Uj, thermal) : 0;
  const jphZone = lit && lights ? -material.q * lit.g * lights.zone : 0;
  const jph = jphZone + (p?.jph ?? 0) + n.jph;
  return {
    Uj,
    zone,
    p,
    n,
    jTh,
    jRLZ,
    jT,
    jphZone,
    jph,
    jBR,
    j: thermal + jT + jph + jBR,
  };
}
