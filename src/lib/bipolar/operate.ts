import { clamp } from "~/lib/clamp";
import {
  diffusionWidth,
  effectiveLength,
  excessAtEdge,
  injection,
  multiplication,
  root,
  slopeAtEnd,
  slopeAtStart,
  type Zone,
  zoneBetween,
  zoneCurrent,
} from "~/lib/physics";

import type { Transistor } from "./transistor";

/** A transistor at its voltages, as an npn: V, cm, cm⁻³, A/cm² */
export interface OperatingPoint {
  UBE: number;
  UCE: number;
  UjBE: number;
  UjBC: number;
  /** Side a is the emitter */
  zoneBE: Zone;
  /** Side a is the base */
  zoneBC: Zone;
  wE: number;
  wB: number;
  wC: number;
  /** Width across which the minorities of the base diffuse */
  wDiffusion: number;
  isPunched: boolean;
  /** Minorities beyond equilibrium at both edges of the base and at the collector's */
  excessE: number;
  excessC: number;
  excessInCollector: number;
  jnE: number;
  jnC: number;
  jpE: number;
  jpC: number;
  jRLZ: number;
  jgen: number;
  /** Recombined in the base */
  jLost: number;
  jInjected: number;
  /** What of it arrives at the collector */
  jArriving: number;
  /** What the emitter's junction alone sends into the base contact */
  jIntoBase: number;
  /** What flows at the collector's junction for U_BE = 0 */
  jBC: number;
  jAvalanche: number;
  jE: number;
  jB: number;
  jC: number;
  M: number;
  /** U_CB at which the base is punched through */
  Upt: number;
  /** What drops across the bulk because the collector injects */
  drop: number;
  /** Barrier that is left of U_D at the two junctions */
  barrierBE: number;
  barrierBC: number;
}

/** The voltage at a junction whose diffusion voltage is U_D: a smooth minimum of both */
function acrossJunction(U: number, UD: number, UT: number): number {
  const k = UT / 4;
  const below = (UD - U) / k;
  return below > 40 ? U : UD - k * Math.log1p(Math.exp(below));
}

/** Even where a zone fills a region, a hundredth of it stays neutral. */
const MOST_OF_REGION = 0.99;

/** In Debye lengths: a base that is used up carries a large current, not an endless one. */
const LEAST_WIDTH = 0.25;

export function operate(
  transistor: Transistor,
  UBE: number,
  UCE: number,
): OperatingPoint {
  const { constants, material, emitter, base, collector } = transistor;
  const { pE0, UDBE, UDBC, UBR, R } = transistor;
  const { q, UT, eps } = material;

  const UjBE = acrossJunction(UBE, UDBE, UT);
  const UBC = UjBE - UCE;
  const UCB = -UBC;

  const barrierBE = UDBE - UjBE;
  const zoneBE = zoneBetween(
    material,
    barrierBE,
    { N: emitter.N, room: MOST_OF_REGION * emitter.W },
    { N: base.N, room: Infinity },
  );
  const wE = emitter.W - zoneBE.wa;
  const excessE = excessAtEdge(material, base.N, UjBE);
  const jpE =
    ((q * emitter.D * pE0) /
      effectiveLength(diffusionWidth(wE, emitter.W, emitter.LD), emitter.L)) *
    injection(UjBE, UT);
  const jRLZ = zoneCurrent(material, zoneBE.w, transistor.tauBE, UjBE);

  const perSlope = q * base.D;
  /** All that depends on the voltage at the collector's junction */
  const behindBase = (UjBC: number) => {
    const barrier = UDBC - acrossJunction(UjBC, UDBC, UT);
    // Near U_D the barrier vanishes: what is left of its zone must not fill a thin collector.
    const share = clamp(barrier / UT, 0.1);
    const zoneBC = zoneBetween(
      material,
      barrier,
      { N: base.N, room: Infinity },
      { N: collector.N, room: MOST_OF_REGION * collector.W * share },
    );
    const wB = Math.max(base.W - zoneBE.wb - zoneBC.wa, 0);
    const wC = collector.W - zoneBC.wb;
    const wDiffusion = Math.hypot(
      clamp(base.W - zoneBC.wa - base.LD, 0, wB),
      LEAST_WIDTH * base.LD,
    );
    const excessC = excessAtEdge(material, base.N, UjBC);
    const excessInCollector = excessAtEdge(material, collector.N, UjBC);
    const jnC = perSlope * slopeAtEnd(excessE, excessC, wDiffusion, base.L);
    const jpC =
      (q * collector.D * excessInCollector) /
      effectiveLength(
        diffusionWidth(wC, collector.W, collector.LD),
        collector.L,
      );
    const jgen = zoneCurrent(material, zoneBC.w, transistor.tauBC, UjBC);
    return {
      UjBC,
      barrierBC: barrier,
      zoneBC,
      wB,
      wC,
      wDiffusion,
      excessC,
      excessInCollector,
      jnC,
      jpC,
      jgen,
      drop: Math.max(0, jpC + jgen - jnC) * R,
    };
  };
  let behind = behindBase(UBC);
  if (behind.drop > 1e-12)
    behind = behindBase(
      root(
        (U) => U + behindBase(U).drop - UBC,
        Math.min(UBC, 0) - 1,
        UBC,
        1e-12,
      ),
    );
  const { wB, wC, wDiffusion, excessC, jnC, jpC, jgen } = behind;

  const jnE = perSlope * slopeAtStart(excessE, excessC, wDiffusion, base.L);
  const jLost =
    (perSlope / base.L) *
    (excessE + excessC) *
    Math.tanh(wDiffusion / (2 * base.L));

  const jInjected = perSlope * slopeAtStart(excessE, 0, wDiffusion, base.L);
  const jArriving = perSlope * slopeAtEnd(excessE, 0, wDiffusion, base.L);

  const M = multiplication(Math.max(0, UCB), UBR, constants, 1000);
  const toBase = Math.max(0, base.W - zoneBE.wb);
  const Upt =
    ((toBase * (base.N + collector.N)) / collector.N) ** 2 /
      (((2 * eps) / q) * (1 / base.N + 1 / collector.N)) -
    UDBC;
  const RNeutral =
    (emitter.R * wE) / emitter.W +
    (collector.R * wC) / collector.W +
    base.R * Math.max(wB / base.W, 0.1);
  const jPunch = Math.max(0, UCB - Upt) / RNeutral;
  const jBreakdown = Math.max(0, UCB - 0.999 * UBR) / RNeutral;
  const jForward = (UBE - UjBE) / R;
  const jAvalanche = (M - 1) * jnC + jBreakdown;

  return {
    ...behind,
    UBE,
    UCE,
    UjBE,
    barrierBE,
    zoneBE,
    wE,
    isPunched: wB === 0,
    excessE,
    jnE,
    jpE,
    jRLZ,
    jLost,
    jInjected,
    jArriving,
    jIntoBase: jInjected - jArriving + jpE + jRLZ + jForward,
    jBC: jnC - jArriving - jpC - jgen,
    jAvalanche,
    jE: jnE + jpE + jRLZ + jPunch + jForward,
    jB: jpE + jRLZ + jLost + jpC + jgen - jAvalanche + jForward,
    jC: jnC + jAvalanche - jpC - jgen + jPunch,
    M,
    Upt,
  };
}
