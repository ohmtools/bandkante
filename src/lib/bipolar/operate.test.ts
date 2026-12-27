import { expect, it } from "vitest";

import { expectClose } from "../../../test/reference";
import { operate } from "./operate";
import { casesOf } from "./testing";
import { transistorOf } from "./transistor";

/** Held by `solve.test.ts` */
const ELSEWHERE = [
  "case",
  "hints",
  "cardHints",
  "limits",
  "rows",
  "markUCE",
  "currents",
  "zonesU",
];

it.each(casesOf<Record<string, unknown>>("bipolar"))(
  "voltages, widths and currents: $name",
  ({ settings, constants, expected, tolerance }) => {
    const transistor = transistorOf(settings, constants);
    const { base } = transistor;
    const point = operate(transistor, settings.UBE, settings.UCE);
    const { zoneBE, zoneBC } = point;
    const known = Object.entries(expected).filter(
      ([name]) => !ELSEWHERE.includes(name),
    );
    expect(known.length).toBeGreaterThan(30);
    expectClose(
      {
        ...point,
        UD_BE: transistor.UDBE,
        UD_BC: transistor.UDBC,
        UBR: transistor.UBR,
        wBE: zoneBE.w,
        wBE_E: zoneBE.wa,
        wBE_B: zoneBE.wb,
        wBC: zoneBC.w,
        wBC_B: zoneBC.wa,
        wBC_C: zoneBC.wb,
        EcE: zoneBE.Ea,
        EcC: zoneBC.Eb,
        wDiff: point.wDiffusion,
        punch: point.isPunched,
        DB: base.D,
        tauB: transistor.tau,
        LB: base.L,
        nB0: base.minority,
        pE0: transistor.pE0,
      },
      Object.fromEntries(known),
      tolerance,
    );
  },
);
