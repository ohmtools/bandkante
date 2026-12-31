import type { Constants } from "~/lib/constants";
import type { Values } from "~/lib/device";
import { isMirrored } from "~/lib/mirror";
import type { SettingsOf } from "~/lib/settings";

import { caseOf } from "./effects";
import { operate, type OperatingPoint } from "./operate";
import { asPnp, layersOf } from "./profile";
import { sharesOf } from "./shares";
import { earlyVoltage, type SmallSignal, smallSignalAt } from "./small-signal";
import type { BipolarState } from "./state";
import { type Transistor, transistorOf } from "./transistor";

export function valuesOf(
  transistor: Transistor,
  point: OperatingPoint,
  signal: SmallSignal,
) {
  const { material, base } = transistor;
  const { UBE, jE, jB, jC, jnE, jnC, zoneBE, zoneBC } = point;
  // j_C = j_BC^r + A_V·j_E: only what the emitter's junction sends counts (p. 193 to 201).
  const { jInjected, jArriving, jIntoBase } = point;
  const hasGain = UBE > 0 && jC > 0 && jArriving > 0 && jIntoBase > 0;
  const hasSmallGain = hasGain && signal.beta0 > 0 && signal.fbeta > 0;
  const Uea = earlyVoltage(transistor, point);
  return {
    UT: material.UT,
    ni: material.ni,
    jE,
    jB,
    jC,
    jnE,
    jnC,
    jpE: point.jpE,
    jpC: point.jpC,
    jRLZ: point.jRLZ,
    jForward: point.jForward,
    jInjected,
    wB: point.wB,
    bBE: zoneBE.wb,
    bBC: zoneBC.wa,
    DB: base.D,
    tauBase: transistor.tau,
    Ln: base.L,
    nEdge: point.excessE,
    UBR: transistor.UBR,
    jBC: Math.max(0, point.jBC),
    ...(hasGain && {
      B: jArriving / jIntoBase,
      gamma: jInjected / (jArriving + jIntoBase),
      alphaT: Math.min(1, jArriving / jInjected),
    }),
    gm: signal.gm,
    CD: signal.CD,
    ...(hasSmallGain && { fbeta: signal.fbeta }),
    ...(hasSmallGain && signal.fT !== undefined && { fT: signal.fT }),
    ...(Uea !== undefined && { Uea }),
  } satisfies Values;
}

export function solve(
  settings: SettingsOf["bipolar"],
  constants: Constants,
): BipolarState {
  const transistor = transistorOf(settings, constants);
  const { material, base } = transistor;
  const point = operate(transistor, settings.UBE, settings.UCE);
  const { UBE, UCE, zoneBC } = point;
  const signal = smallSignalAt(transistor, point);
  const layers = layersOf(transistor, point);
  const transit =
    point.wDiffusion ** 2 / (2 * base.D) +
    zoneBC.w / (2 * material.electrons.vsat);
  // The collector's junction does not block, and one of the two conducts and stores charge.
  const isFilled = UBE >= UCE && (UBE > 0 || UBE > UCE);
  return {
    simulation: "bipolar",
    settings,
    constants,
    case: caseOf(transistor, point),
    values: valuesOf(transistor, point, signal),
    beta0: signal.beta0,
    isCollectorFull: zoneBC.isAtContact,
    tau: isFilled ? settings.tau0 : transit,
    UjBE: point.UjBE,
    UjBC: point.UjBC,
    UDBE: transistor.UDBE,
    UDBC: transistor.UDBC,
    jInjected: point.jInjected,
    jAvalanche: point.jAvalanche,
    shares: sharesOf(point),
    ...(isMirrored(settings) ? asPnp(layers) : layers),
  };
}
