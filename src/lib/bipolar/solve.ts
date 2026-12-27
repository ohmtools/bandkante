import type { Constants } from "~/lib/constants";
import type { SettingsOf } from "~/lib/settings";

import { caseOf } from "./effects";
import { operate } from "./operate";
import { layersOf } from "./profile";
import { sharesOf } from "./shares";
import { earlyVoltage, smallSignalAt } from "./small-signal";
import type { BipolarState } from "./state";
import { transistorOf } from "./transistor";

export function solve(
  settings: SettingsOf["bipolar"],
  constants: Constants,
): BipolarState {
  const transistor = transistorOf(settings, constants);
  const { material, base } = transistor;
  const point = operate(transistor, settings.UBE, settings.UCE);
  const { UBE, UCE, jE, jB, jC, jnE, jnC, zoneBE, zoneBC } = point;

  // Else they are ratios of tiny currents, or the collector injects as much back.
  const isInjecting = UBE > 0 && jnE > 0 && jnC > 0;
  // An empty base adds carriers of its own to those of the emitter.
  const isGenerating = jnC > jnE * (1 + 1e-9);
  // The notes leave the reverse current of the collector out of B.
  const jBC = Math.max(0, -(point.jpC + point.jgen));
  const fromEmitter = jC - jBC;
  const intoBase = jB + jBC;
  const hasGain =
    isInjecting && !isGenerating && fromEmitter > 0 && intoBase > 0;
  const signal = smallSignalAt(transistor, point);
  const hasSmallGain = hasGain && signal.beta0 > 0 && signal.fbeta > 0;
  const Uea = earlyVoltage(transistor, point);
  const transit =
    point.wDiffusion ** 2 / (2 * base.D) +
    zoneBC.w / (2 * material.electrons.vsat);

  return {
    simulation: "bipolar",
    settings,
    constants,
    case: caseOf(transistor, point),
    values: {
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
      wB: point.wB,
      bBE: zoneBE.wb,
      bBC: zoneBC.wa,
      DB: base.D,
      tauBase: base.tau,
      Ln: base.L,
      nEdge: point.excessE,
      UBR: transistor.UBR,
      jBC,
      ...(hasGain && { B: fromEmitter / intoBase }),
      ...(isInjecting && { gamma: jnE / jE }),
      ...(isInjecting && !isGenerating && { alphaT: Math.min(1, jnC / jnE) }),
      gm: signal.gm,
      CD: signal.CD,
      ...(hasSmallGain && { fbeta: signal.fbeta }),
      ...(hasSmallGain && signal.fT !== undefined && { fT: signal.fT }),
      ...(Uea !== undefined && { Uea }),
    },
    beta0: signal.beta0,
    tau: UBE > 0 && UBE >= UCE ? base.tau : transit,
    UjBE: point.UjBE,
    UjBC: point.UjBC,
    UDBE: transistor.UDBE,
    UDBC: transistor.UDBC,
    jInjected: point.jInjected,
    jAvalanche: point.jAvalanche,
    shares: sharesOf(point),
    ...layersOf(transistor, point, settings.type === "pnp"),
  };
}
