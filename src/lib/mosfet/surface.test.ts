import { describe, expect, it } from "vitest";

import { negated } from "~/lib/mirror";
import { materialAt } from "~/lib/physics";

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

  it("the bending there is the same along the channel and across it", () => {
    for (const given of [
      { UDS: 1 },
      { UDS: 2, L: 1e-5 },
      { UDS: -0.4, UBS: -1 },
      { UDS: 3, UGS: -2 },
    ]) {
      const state = conducting(given);
      const { surface, settings } = state;
      const { psi } = state.along([settings.cut]);
      expectClose(psi[0], surface.psi, 1e-9);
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

describe.each(TYPES)("the drawn edges of a %s", (type) => {
  const isPfet = type === "pfet";
  const SETTINGS: Given[] = [
    {},
    { UGS: -1 },
    { UBS: -1, cut: 1 },
    { T: 400, NA: 1e16, UDS: -0.3 },
  ];

  it.each(SETTINGS)(
    "are as far from W_F in the substrate as its doping says: %o",
    (given) => {
      const { settings, constants, across } = solved({ ...given, type });
      const { NLT, NVT, UT } = materialAt("Si", settings.T, constants);
      const { WL, WV } = across.at([1]);
      const distance = isPfet ? WL[0] - across.WF : across.WF - WV[0];
      const states = isPfet ? NLT : NVT;
      expectClose(distance, UT * Math.log(states / settings.NA), 1e-9);
    },
  );

  it.each(SETTINGS)("and the Fermi levels give n and p: %o", (given) => {
    const { settings, constants, across } = solved({ ...given, type });
    const { NLT, NVT, ni, UT } = materialAt("Si", settings.T, constants);
    const [WFn, WFp] = isPfet
      ? [across.WF, across.WFn]
      : [across.WFn, across.WF];
    const { n, p, WL, WV } = across.at([0, across.depth / 9, 1]);
    for (let i = 0; i < n.length; i++) {
      expectClose(NLT * Math.exp((WFn - WL[i]) / UT), n[i], 1e-6);
      expectClose(NVT * Math.exp((WV[i] - WFp) / UT), p[i], 1e-6);
      expectClose(n[i] * p[i], ni ** 2 * Math.exp((WFn - WFp) / UT), 1e-6);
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

describe("the bands along the channel", () => {
  const PLACES = Float64Array.from({ length: 321 }, (_, i) => i / 200 - 0.3);

  it("begin at the source with 0 and end at the drain with −U_DS, for a pFET in W_V with the other sign (p. 298)", () => {
    for (const UDS of [-0.5, 0, 0.1, 3])
      for (const UBS of [-2, 0]) {
        const at = [-0.3, 1.3];
        const { WL } = solved({ UDS, UBS }).bandsAlong(at);
        const { WV } = solved({ type: "pfet", UDS, UBS }).bandsAlong(at);
        expectClose(Array.from(WL), [0, -UDS], 1e-9);
        expectClose(Array.from(WV), [0, UDS], 1e-9);
      }
  });

  it("are flat or fall steadily to the drain while the channel is open, for a pFET those of the holes (p. 298)", () => {
    for (const UGS of [1, 2, 3])
      for (const UDS of [0, 0.1, 0.2, 1, 3]) {
        const { WL } = solved({ UGS, UDS }).bandsAlong(PLACES);
        const { WV } = solved({ type: "pfet", UGS, UDS }).bandsAlong(PLACES);
        // A little barrier behind the source is left just above the threshold.
        const room = UGS > 1 ? 0.001 : 0.1;
        for (const falling of [WL, negated(WV)]) {
          const top = Array.from(falling).indexOf(Math.max(...falling));
          expect(falling[top], `${UGS} V, ${UDS} V`).toBeLessThan(room);
          expect(Math.min(...falling)).toBeGreaterThan(-UDS - 1e-9);
          for (let i = top + 1; i < falling.length; i++)
            expect(falling[i]).toBeLessThan(falling[i - 1] + 1e-9);
        }
      }
  });

  it("have no step anywhere, and an open channel hardly has a barrier", () => {
    for (const given of [{}, { UGS: 0 }, { UGS: 3, UDS: 0.1 }, { UBS: -2 }]) {
      const { WL } = solved(given).bandsAlong(PLACES);
      const largest = Math.max(...WL) - Math.min(...WL);
      for (let i = 1; i < WL.length; i++)
        expect(Math.abs(WL[i] - WL[i - 1])).toBeLessThan(0.06 * largest);
    }
    const open = solved({ UGS: 2, UDS: 0.1 }).bandsAlong(PLACES).WL;
    expect(Math.max(...open)).toBeLessThan(0.1);
    const closed = solved({ UGS: 0, UDS: 0.1 }).bandsAlong(PLACES).WL;
    expect(Math.max(...closed)).toBeGreaterThan(0.4);
  });
});

describe.each(TYPES)(
  "under the gate of a hot %s with a forward voltage at the substrate",
  (type) => {
    const at = (UGS: number) =>
      solved({ type, T: 450, UBS: 0.5, NA: 1e15, UGS, UDS: 1 });

    it.fails("the surface is inverted while the channel is open", () => {
      const { values, surface } = at(0);
      expect(values.a).toBeGreaterThan(0.1);
      expect(["threshold", "strong"]).toContain(surface.state);
    });

    it("the surface is not inverted while the channel is closed", () => {
      const { values, surface } = at(-0.5);
      expect(values.a).toBeLessThan(-0.1);
      expect(["threshold", "strong"]).not.toContain(surface.state);
    });
  },
);
