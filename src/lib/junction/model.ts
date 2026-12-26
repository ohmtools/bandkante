import type { Constants } from "~/lib/constants";
import {
  type Breakdown,
  breakdown,
  builtInVoltage,
  debyeLength,
  diffusionLength,
  diffusionWidth,
  effectiveDoping,
  effectiveLength,
  excessAtEdge,
  injection,
  lifetime,
  majorities,
  type MaterialAt,
  materialAt,
  mobility,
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

/** One of the two regions; its minorities carry the current. */
export interface Doped {
  N: number;
  width: number;
  /** In equilibrium, cm⁻³ */
  majority: number;
  minority: number;
  lnMinority: number;
  /** Of the minorities */
  D: number;
  L: number;
  tau: number;
  mobility: { majority: number; minority: number };
  debye: number;
}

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
  barrier: number;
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

const LEAST_BARRIER = 1e-3;
/** Of each region as much stays neutral, at least. */
const LEAST_NEUTRAL = 0.01;
/** Without any carrier to multiply the avalanche starts from this, A/cm². */
const LEAST_CURRENT = 1e-30;

function dopedWith(
  N: number,
  width: number,
  tau0: number,
  material: MaterialAt,
  constants: Constants,
  [major, minor]: readonly ["electrons" | "holes", "electrons" | "holes"],
): Doped {
  const { ni, lnNi, UT } = material;
  const majority = majorities(N, ni);
  const lnMinority = 2 * lnNi - Math.log(majority);
  const minorityMobility = mobility(material[minor], N);
  const D = UT * minorityMobility;
  const tau = lifetime(tau0, N, constants);
  return {
    N,
    width,
    majority,
    minority: Math.exp(lnMinority),
    lnMinority,
    D,
    L: diffusionLength(D, tau),
    tau,
    mobility: {
      majority: mobility(material[major], N),
      minority: minorityMobility,
    },
    debye: debyeLength(material, majority),
  };
}

export function junctionAt(
  settings: SettingsOf["junction"],
  constants: Constants,
  T: number,
): Junction {
  const { NA, ND, Wp, Wn, tau0, metal } = settings;
  const material = materialAt(settings.material, T, constants);
  const { UT, NLT } = material;
  const p = metal
    ? null
    : dopedWith(NA, Wp, tau0, material, constants, ["holes", "electrons"]);
  const n = dopedWith(ND, Wn, tau0, material, constants, [
    "electrons",
    "holes",
  ]);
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
  const { N, width: W, D, L, debye } = region;
  const width = W - taken;
  const diffusing = diffusionWidth(width, W, debye);
  const LEff = effectiveLength(diffusing, L);
  const excess = excessAtEdge(material, N, Uj);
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
const tunnelCurrent = (jP: number, U: number, { UP }: Constants) =>
  jP * (U / UP) * Math.exp(1 - Math.max(0, U / UP));

/** Counted positive; endless from U_BR on where the avalanche has a share */
function breakdownCurrent(
  { breakdown: { UBR, avalanche }, constants }: Junction,
  U: number,
  current: number,
) {
  const { expAval, jZener, UsZener } = constants;
  let j = 0;
  if (avalanche > 0) {
    const share = (U / UBR) ** expAval;
    const more = share < 1 ? share / (1 - share) : Infinity;
    j += avalanche * more * Math.max(Math.abs(current), LEAST_CURRENT);
  }
  if (avalanche < 1)
    j -=
      (1 - avalanche) *
      jZener *
      Math.exp((U - UBR) / UsZener) *
      Math.expm1(-U / UsZener);
  return j;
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
  const barrier = Math.max(UD - Uj, LEAST_BARRIER);
  const sideOf = ({ N, width }: Doped) => ({
    N,
    room: (1 - LEAST_NEUTRAL) * width,
  });
  const zone = junction.p
    ? zoneBetween(material, barrier, sideOf(junction.p), sideOf(junction.n))
    : zoneAtMetal(material, barrier, sideOf(junction.n));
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
    barrier,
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
