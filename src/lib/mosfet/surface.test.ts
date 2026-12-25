import { describe, expect, it } from "vitest";

import { expectClose } from "../../../test/reference";
import { type Given, solved } from "./testing";

const TYPES = ["nfet", "pfet"] as const;

describe.each(TYPES)("under the gate of a %s", (type) => {
  const conducting = (given: Given & { UDS: number }) =>
    solved({ ...given, type, cut: given.UDS < 0 ? 1 : 0 });

  it("the end that conducts is inverted exactly when the channel is open", () => {
    for (const L of [3e-6, 1e-5, 1e-3])
      for (const UBS of [0, -1])
        for (const UDS of [-0.5, 0, 0.5, 5])
          for (let UGS = -1; UGS <= 3; UGS += 0.05) {
            const { values, surface } = conducting({ L, UBS, UDS, UGS });
            const overdrive = values.a ?? values.aRev!;
            const isInverted = ["threshold", "strong"].includes(surface.state);
            const where = `L ${L}, UBS ${UBS}, UDS ${UDS}, UGS ${UGS}`;
            if (overdrive > 0.01) expect(isInverted, where).toBe(true);
            if (overdrive < -0.06) expect(isInverted, where).toBe(false);
          }
  });

  it("the bending there is the same along the channel, across it and for the oxide's field", () => {
    for (const given of [
      { UDS: 1 },
      { UDS: 2, L: 1e-5 },
      { UDS: -0.4, UBS: -1 },
      { UDS: 3, UGS: -2 },
    ]) {
      const state = conducting(given);
      const { across, surface, values, settings } = state;
      const { psi } = state.along([settings.cut]);
      expectClose(psi[0], surface.psi, 1e-9);
      expectClose(Math.abs(across.Uox), Math.abs(values.Uox), 1e-9);
      expectClose(values.Eox, values.Uox / settings.dox, 1e-12);
    }
  });

  it("every cross-section begins with the bending of its surface and has values everywhere", () => {
    for (const given of [
      {},
      { UGS: -2 },
      { UDS: -0.6, UBS: 0.5, cut: 1 },
      { UDS: -1, cut: 1 },
      { UDS: -1, UBS: 0.5, cut: 1, NA: 1e15 },
    ]) {
      const { across, surface } = solved({ ...given, type });
      const { WL, ...others } = across.at([0, across.depth / 10, 1]);
      expectClose(WL[2] - WL[0], surface.psi, 1e-9);
      expect(others.n[0]).toBe(surface.n);
      expect(others.p[0]).toBe(surface.p);
      for (const line of [WL, ...Object.values(others)])
        expect(line.every(Number.isFinite)).toBe(true);
    }
  });
});

it("a reverse voltage at the substrate splits the Fermi levels, and W_L follows that of the channel", () => {
  const { across } = solved({ UGS: 2, UBS: -2, cut: 0 });
  expectClose(across.WFn, -2, 1e-9);
  const [WL] = across.at([0]).WL;
  expect(Math.abs(WL - across.WFn)).toBeLessThan(0.3);
});

it("a pFET turns all that is shown: holes gather where the bands bend upwards", () => {
  const { surface } = solved({ type: "pfet", UGS: 2 });
  expect(surface.psi).toBeLessThan(0);
  expect(surface.p).toBeGreaterThan(surface.n);
});
