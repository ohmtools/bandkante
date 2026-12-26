import { describe, expect, it } from "vitest";

import { expectClose } from "../../../test/reference";
import { bipolar } from ".";
import { operate } from "./operate";
import { earlyVoltage, smallSignalAt } from "./small-signal";
import { casesOf, solved } from "./testing";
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

describe("the Early voltage", () => {
  const Uea = (...given: Parameters<typeof solved>) =>
    solved(...given).values.Uea;

  it("hardly depends on U_BE", () => {
    for (const UBE of [0.05, 0.2, 0.4]) expectClose(Uea({ UBE }), Uea(), 0.05);
  });

  it("knows nothing of the avalanche", () => {
    expect(Uea({ NB: 5e17, NC: 5e17, UCE: 4 })).toBeGreaterThan(50);
  });

  it("is only there where the collector blocks and the emitter injects", () => {
    for (const given of [
      { UCE: 0.1 },
      { UCE: 0.2 },
      { UBE: 0 },
      { UBE: 0, UCE: -0.65 },
    ])
      expect(Uea(given)).toBeUndefined();
  });
});
