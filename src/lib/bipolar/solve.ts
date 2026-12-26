import type { Constants } from "~/lib/constants";
import type { SettingsOf } from "~/lib/settings";

import { baseCurrent, caseOf } from "./effects";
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
  // More of it falsifies B, up to a pole where j_B turns its sign.
  const isLeaking = -(point.jpC + point.jgen) > baseCurrent(point) / 2;
  // An empty base adds carriers of its own to those of the emitter.
  const isGenerating = jnC > jnE * (1 + 1e-9);
  const hasGain = isInjecting && jC > 0 && jB > 0 && !isLeaking;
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
      ...(hasGain && { B: jC / jB }),
      ...(isInjecting && { gamma: jnE / jE }),
      ...(isInjecting && !isGenerating && { alphaT: Math.min(1, jnC / jnE) }),
      gm: signal.gm,
      CD: signal.CD,
      ...(hasSmallGain && { fbeta: signal.fbeta, fT: signal.fT }),
      ...(Uea !== undefined && { Uea }),
    },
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
