import { describe, expect, it } from "vitest";

import { INITIAL } from "~/lib/parameters";
import { placesOf } from "~/lib/places";
import { materialAt } from "~/lib/physics";

import { expectClose } from "../../../test/reference";
import { bipolar } from ".";
import type { BipolarState } from "./state";
import { casesOf, type Given, solved } from "./testing";

interface Block {
  x0: number;
  x1: number;
  rho: number;
  E0: number;
  E1: number;
}

type Curve = "n" | "p" | "WL" | "WFn" | "WFp" | "E";

interface Expected extends Record<Curve, number[]> {
  edges: number[];
  x: number[];
  blocks: Block[];
}

it.each(casesOf<Expected>("bipolar-profiles"))(
  "reference values: $name",
  ({ settings, constants, expected, tolerance }) => {
    const { regions, blocks, profile } = bipolar.solve(settings, constants);
    const { x, edges } = expected;
    const ends = regions.slice(0, -1).map(({ to }) => to);
    expectClose(ends, edges, tolerance);
    const actual = blocks.map(({ from, to, rho, fieldFrom, fieldTo }) => ({
      x0: from,
      x1: to,
      rho,
      E0: fieldFrom,
      E1: fieldTo,
    }));
    expectClose(actual, expected.blocks, tolerance, 1e-3);

    const at = profile(x);
    for (const name of ["n", "p"] as const) {
      const there = (_: number, i: number) => expected[name][i] > 1e-3;
      expectClose(
        [...at[name]].filter(there),
        expected[name].filter(there),
        tolerance,
        0,
        name,
      );
    }
    for (const name of ["WL", "WFn", "WFp", "E"] as const) {
      const span = Math.max(...expected[name]) - Math.min(...expected[name]);
      const room = tolerance * Math.max(span, 0.1);
      expectClose([...at[name]], expected[name], 0, room, name);
    }
  },
);

const TYPES = ["npn", "pnp"] as const;

/** `count` steps through each region, from edge to edge */
const placesIn = ({ regions }: BipolarState, count: number) =>
  regions.flatMap(({ from, to }) =>
    Array.from(
      { length: count + 1 },
      (_, i) => from + ((to - from) * i) / count,
    ),
  );

const VOLTAGES = [0, 0.65, 0.86].flatMap((UBE) =>
  [-0.8, -0.3, 0, 0.1].map((UCE) => ({ UBE, UCE })),
);
const COLLECTORS = [1e-5, 1e-4, 1e-3, 0.03].map((WC) => ({ WC }));

const SATURATED: Given[] = TYPES.flatMap((type) =>
  COLLECTORS.flatMap((collector) =>
    VOLTAGES.map((voltages) => ({ type, ...collector, ...voltages })),
  ),
);
const BLOCKING: Given[] = TYPES.flatMap((type) =>
  [
    {},
    { UBE: 0.86 },
    { UBE: 0 },
    { UBE: -3 },
    { NE: 1e17, NB: 1e17, UBE: 0.8 },
    { T: 450, UBE: 0.6 },
    { NC: 1e14, WC: 1e-5, UCE: 10 },
  ].map((given) => ({ type, ...given })),
);

describe("n and p", () => {
  it.each([...SATURATED, ...BLOCKING])(
    "n·p = n_i²·e^(U_j/U_T) in both zones, and no step at any edge: %o",
    (given) => {
      const state = solved(given);
      const { regions, profile, values, UjBE, UjBC } = state;
      const { ni, UT } = values as { ni: number; UT: number };
      for (const [zone, U] of [
        [regions[1], UjBE],
        [regions[3], UjBC],
      ] as const) {
        const { n, p } = profile(
          [0.01, 0.2, 0.5, 0.8, 0.99].map(
            (share) => zone.from + share * (zone.to - zone.from),
          ),
        );
        n.forEach((_, i) => {
          const ln = Math.log(n[i]) + Math.log(p[i]);
          // Between the two laws of p. 127 and 139 at most half of U_T more
          expectClose(ln, 2 * Math.log(ni) + U / UT, 0, 0.5);
        });
      }

      for (const { to } of regions.slice(0, 4)) {
        const near = [-2, -1, 0, 1, 2].map((i) => to * (1 + i * 1e-12));
        const { n, p, WL } = profile(near);
        for (const density of [n, p]) {
          const steps = density
            .slice(1)
            .map((d, i) => Math.abs(d - density[i]));
          // The slopes on both sides explain the steps onto and off the edge.
          const most = 1.5 * (steps[0] + steps[3]) + 1e-4 * density[2] + 1e-3;
          expect(Math.max(...steps)).toBeLessThan(most);
        }
        expect(Math.abs(WL[3] - WL[1])).toBeLessThan(1e-6);
      }
    },
  );

  it("are never below 0", () => {
    for (const given of [...SATURATED, ...BLOCKING]) {
      const state = solved(given);
      const { n, p } = state.profile(placesIn(state, 40));
      expect(Math.min(...n, ...p)).toBeGreaterThanOrEqual(0);
    }
  });

  it("the majorities change by less than twice from place to place around the collector's zone", () => {
    for (const given of SATURATED) {
      const state = solved(given);
      if (state.UjBC < 0.6) continue;
      const [, , base, , collector] = state.regions;
      const middle = (collector.from + collector.to) / 2;
      const x = placesIn(state, 40).filter((x) => x >= base.from && x < middle);
      const { n, p } = state.profile(x);
      const majority = n.map((_, i) => Math.max(n[i], p[i]));
      for (let i = 1; i < x.length; i++) {
        const ratio = majority[i] / majority[i - 1];
        expect(Math.max(ratio, 1 / ratio)).toBeLessThan(2);
      }
    }
  });
});

describe("bands", () => {
  it("runs on without a step through the junction in strong injection", () => {
    const { regions, profile } = solved({ type: "pnp", NB: 1e16, UBE: 0.87 });
    const junction = INITIAL.bipolar.WE;
    expect(regions[1].from).toBeLessThan(junction);
    expect(regions[1].to).toBeGreaterThan(junction);
    const { n, p, WFp } = profile([junction * (1 - 1e-9), junction]);
    expect(n[1] / n[0]).toBeCloseTo(1, 1);
    expect(p[1] / p[0]).toBeCloseTo(1, 1);
    expect(WFp[1]).toBeCloseTo(WFp[0], 2);
  });

  it("a pnp's Fermi levels lie as deep below the bands as its carriers tell", () => {
    const { profile, settings, constants } = solved({ type: "pnp", UBE: 0 });
    const { NLT, NVT, UT } = materialAt("Si", settings.T, constants);
    const { WE, WB } = settings;
    const { n, p, WL, WV, WFn, WFp } = profile([WE / 2, WE + WB / 2]);
    for (let i = 0; i < 2; i++) {
      expect(WL[i] - WFn[i]).toBeCloseTo(UT * Math.log(NLT / n[i]), 3);
      expect(WFp[i] - WV[i]).toBeCloseTo(UT * Math.log(NVT / p[i]), 3);
    }
  });

  it("the Fermi levels of emitter and collector lie |U_CE| apart", () => {
    for (const given of [...SATURATED, ...BLOCKING]) {
      const { regions, profile, settings } = solved(given);
      const { WFn, WFp } = profile([0, regions[4].to]);
      const [emitter, collector] = settings.type === "npn" ? WFn : WFp;
      const sign = settings.type === "npn" ? -1 : 1;
      expectClose(collector - emitter, sign * settings.UCE, 0, 1e-6);
    }
  });

  it("the Fermi levels stay near the bands where carriers are", () => {
    for (const given of SATURATED) {
      const state = solved(given);
      const { WL, WV, WFn, WFp } = state.profile(placesIn(state, 40));
      WL.forEach((_, i) => {
        for (const level of [WFn[i], WFp[i]]) {
          expect(level).toBeLessThan(WL[i] + 0.5);
          expect(level).toBeGreaterThan(WV[i] - 0.5);
        }
      });
    }
  });

  it("have no step: the field makes up every difference", () => {
    for (const given of SATURATED) {
      const state = solved(given);
      const { WE, WB } = state.settings;
      const x = [...placesIn(state, 40), WE, WE + WB].sort((a, b) => a - b);
      const { phi, E } = state.profile(x);
      const { E: before } = state.profile(x.map((x) => x * (1 - 1e-12)));
      for (let i = 1; i < x.length; i++) {
        const fields = [E[i - 1], before[i], E[i]].map(Math.abs);
        const most = 1.3 * Math.max(...fields) * (x[i] - x[i - 1]) + 2e-4;
        expect(Math.abs(phi[i] - phi[i - 1])).toBeLessThanOrEqual(most);
      }
    }
  });

  it("have none on the screen either where a zone fills its region", () => {
    for (const given of [
      { NC: 1e14, WC: 1e-5, UCE: 10 },
      { NE: 1e17, NB: 1e17, WE: 1e-5, UBE: -5 },
    ]) {
      const state = solved(given);
      const { xOf } = placesOf(state);
      const { WL } = state.profile(
        Array.from({ length: 241 }, (_, i) => xOf(i / 240)),
      );
      const span = Math.max(...WL) - Math.min(...WL);
      for (let i = 1; i < WL.length; i++)
        expect(Math.abs(WL[i] - WL[i - 1])).toBeLessThan(0.1 * span);
    }
  });
});

describe("space charge and field", () => {
  const PUNCHED: Given[] = [
    { NB: 1e16, WB: 5e-5, UCE: 9 },
    { NB: 1e15, WB: 2e-5, UBE: 0 },
    { WB: 5e-6 },
  ];

  it("regions, zones and blocks follow each other", () => {
    for (const given of [...SATURATED, ...BLOCKING, ...PUNCHED]) {
      const { regions, blocks, settings } = solved(given);
      const edges = regions.flatMap(({ from, to }) => [from, to]);
      const ends = blocks.flatMap(({ from, to }) => [from, to]);
      for (const x of [edges, ends])
        expect(x).toEqual([...x].sort((a, b) => a - b));
      expect(edges[0]).toBe(0);
      const { WE, WB, WC } = settings;
      expect(edges.at(-1)).toBeCloseTo(WE + WB + WC, 12);
      const sign = settings.type === "npn" ? 1 : -1;
      const signs = blocks.map(({ rho }) => Math.sign(rho));
      expect(signs).toEqual([sign, -sign, -sign, sign]);
    }
  });

  it("both edges of a zone belong to it, however far in reverse", () => {
    for (const given of [...SATURATED, ...BLOCKING]) {
      const { regions, profile } = solved(given);
      for (const { kind, from, to } of regions) {
        if (kind !== "depletion") continue;
        const near = 1e-6 * (to - from);
        const { WFn, WFp } = profile([from, from + near, to - near, to]);
        for (const [left, inLeft, inRight, right] of [WFn, WFp]) {
          expectClose(left, inLeft, 0, 0.01);
          expectClose(right, inRight, 0, 0.01);
        }
      }
    }
  });

  it("the field meets at both junctions, where it is greatest", () => {
    for (const given of BLOCKING) {
      const { blocks, constants, settings } = solved(given);
      const [emitter, left, right, collector] = blocks;
      expectClose(emitter.fieldTo, left.fieldFrom, 1e-9);
      expectClose(right.fieldTo, collector.fieldFrom, 1e-9);
      const { q, eps0, epsr_Si } = constants;
      const perCm = (q * settings.NB) / (eps0 * epsr_Si);
      expectClose(
        Math.abs(left.fieldFrom),
        perCm * (left.to - left.from),
        1e-9,
      );
      expectClose(
        Math.abs(right.fieldTo),
        perCm * (right.to - right.from),
        1e-9,
      );
    }
  });

  it("the current that the collector injects needs a field in it", () => {
    const { regions, profile } = solved({ UBE: 0.6, UCE: -1 });
    const { from, to } = regions[4];
    const { E } = profile([from, (from + to) / 2, to]);
    expect(Math.min(...E)).toBeGreaterThan(500);
  });

  it("a thin collector holds no large field beyond the diffusion voltage", () => {
    for (const UCE of [-0.2, -0.5, -0.8]) {
      const { regions, blocks, profile } = solved({
        NC: 1e14,
        WC: 0.11e-4,
        UCE,
      });
      const { from, to } = regions[4];
      const fields = [
        ...blocks.slice(2).flatMap((one) => [one.fieldFrom, one.fieldTo]),
        ...profile([from, (from + to) / 2]).E,
      ];
      expect(Math.max(...fields.map(Math.abs))).toBeLessThan(1e5);
    }
  });
});

it.each([
  { NC: 3e17, WC: 1e-4, UBE: 0.9, UCE: -0.2 },
  { NC: 3e17, WC: 1e-4, UBE: 0.9, UCE: -0.1 },
  { NC: 1e18, WC: 2e-5, UBE: 0.3, UCE: -0.7 },
])(
  "the contact of a collector full of minorities keeps those it always has: %o",
  (given) => {
    const { settings, values, profile } = solved({ ...given, T: 280 });
    const { n, p } = profile([settings.WE + settings.WB + settings.WC]);
    const decades = Math.log10(n[0] * p[0]) - 2 * Math.log10(values.ni!);
    expect(Math.abs(decades)).toBeLessThan(1);
  },
);
