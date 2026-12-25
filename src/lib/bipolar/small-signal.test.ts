import { it } from "vitest";

import { expectClose } from "../../../test/reference";
import { bipolar } from ".";
import { operate } from "./operate";
import { earlyVoltage, smallSignalAt } from "./small-signal";
import { casesOf } from "./testing";
import { transistorOf } from "./transistor";

it.each(casesOf<Record<string, number | null>>("bipolar-small-signal"))(
  "$name",
  ({ settings, constants, expected, tolerance }) => {
    const transistor = transistorOf(settings, constants);
    const point = operate(transistor, settings.UBE, settings.UCE);
    const signal = smallSignalAt(transistor, point);
    const actual = {
      ...signal,
      beta: signal.beta0,
      CSBE: signal.CsBE,
      CSBC: signal.CsBC,
      Uea: earlyVoltage(transistor, point) ?? null,
      tau: bipolar.solve(settings, constants).tau,
    };
    expectClose(actual, expected, tolerance);
  },
);
