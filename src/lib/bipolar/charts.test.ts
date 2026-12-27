import { describe, expect, it } from "vitest";

import type { Curve } from "~/lib/chart";
import { withoutSubscripts } from "~/lib/subscripts";
import { formulaOf } from "~/lib/formulas";
import { say, type TextKey } from "~/lib/texts";

import { expectClose, reference } from "../../../test/reference";
import { bipolar } from ".";
import { type Given, solved } from "./testing";

const chart = (name: string, given: Given = {}, log = false) =>
  bipolar.charts[name](solved(given), { language: "de", log });

describe("texts and looks", () => {
  type Look = Pick<Curve, "name" | "colour" | "width" | "dashed">;
  interface Expected {
    titles: { x: string; y: string };
    description: string;
    note?: string;
    curves: (Look & { y: unknown })[];
    guides: { text: string }[];
    below: string[];
  }
  const { cases } = reference<
    Given,
    Expected,
    { sim: string; chart: string; log?: boolean }
  >("pictures-charts");

  it.each(cases.filter(({ sim }) => sim === "bipolar"))(
    "$name",
    ({ given, chart: name, log, expected }) => {
      const drawn = chart(name, given, log);
      expect({ x: drawn.x.title, y: drawn.y.title }).toEqual(expected.titles);
      const description = say("de", "chartDescription", {
        name: say("de", `charts.${name}` as TextKey),
        values: drawn.values,
      });
      expect(withoutSubscripts(description)).toBe(expected.description);
      expect(drawn.note).toBe(expected.note);
      expect(drawn.curves.map(({ x, y, ...look }) => look)).toEqual(
        expected.curves.map(({ y, ...look }) => look),
      );
      expect(drawn.guides.map(({ text }) => text)).toEqual([
        ...expected.guides.map(({ text }) => text),
        ...expected.below,
      ]);
    },
  );
});

const SETTINGS: Given[] = [
  {},
  { UBE: 0.86 },
  { UBE: 0.8, UCE: 0.1 },
  { UBE: 0.7, UCE: 0 },
  { UCE: -0.6 },
  { UBE: 0 },
  { UBE: -3 },
  { UBE: 0.3, UCE: 8 },
  { NB: 5e17, NC: 5e17, UCE: 5.5 },
  { NB: 1e16, WB: 5e-5, UCE: 3 },
].flatMap((given) =>
  (["npn", "pnp"] as const).map((type) => ({ type, ...given })),
);

describe("the operating point", () => {
  const DRAWN = { output: 2, transfer: 0, betaIc: 0 } as const;

  it.each(
    SETTINGS.flatMap((given) =>
      [false, true].map((log) => ({ log, ...given })),
    ),
  )("lies on its curve: %o", ({ log, ...given }) => {
    for (const [name, index] of Object.entries(DRAWN)) {
      const { curves, point } = chart(name, given, log);
      if (!point) continue;
      const { x, y } = curves.filter(({ dashed }) => !dashed)[index];
      const own = Array.from(x).indexOf(point.x);
      expect(own, name).toBeGreaterThanOrEqual(0);
      expectClose(point.y, y[own], 1e-9);
    }
  });
});

it.each(SETTINGS)(
  "B, its chart, that over f and the formula at j_C agree on a gain: %o",
  (given) => {
    const state = solved(given);
    const hasGain = state.values.B !== undefined;
    if (!hasGain) expect(formulaOf(state, "jC")).toBe("jCdiff");
    const { point, note } = chart("betaIc", given);
    expect({ point: point !== null, note: !note }).toEqual({
      point: hasGain,
      note: hasGain,
    });
    const overF = chart("betaF", given);
    expect({ curves: overF.curves.length, note: !overF.note }).toEqual({
      curves: hasGain ? 1 : 0,
      note: hasGain,
    });
  },
);

describe("the line of the Early voltage", () => {
  const STRONG: Given = { NB: 1e15, NC: 1e17, WB: 5e-4 };
  const dashed = (given: Given, log?: boolean) =>
    chart("output", given, log).curves.filter(({ dashed }) => dashed);

  it("meets the axis at −U_ea and the operating point", () => {
    const { Uea, jnC } = solved(STRONG).values;
    expect(Uea).toBeLessThan(60);
    const { x, guides } = chart("output", STRONG);
    expect(x.from).toBeLessThanOrEqual(-Uea!);
    expect(guides).toMatchObject([{ axis: "x", at: -Uea! }]);
    const [line] = dashed(STRONG);
    expect(line).toMatchObject({ x: [-Uea!, 5], y: [0, jnC] });
  });

  it("is missing on a logarithmic scale and where U_ea is large", () => {
    expect(dashed(STRONG, true)).toEqual([]);
    expect(solved({ NB: 1e18 }).values.Uea).toBeGreaterThan(60);
    expect(dashed({ NB: 1e18 })).toEqual([]);
  });
});

// The axis leaves out a dip lower than both neighbours: one that stands twice is its own neighbour.
it.each(SETTINGS)(
  "a logarithmic chart has each voltage once, so its axis does not begin where a current changes its sign: %o",
  (given) => {
    for (const name of ["output", "transfer"])
      for (const { x } of chart(name, given, true).curves)
        expect(Array.from(x), name).toEqual([...new Set(Array.from(x))]);
  },
);

it("a family of output curves that lies above 0 begins at 0, not above its smallest current", () => {
  expect(chart("output", { UBE: -5 }).y.from).toBe(0);
});

it("B rises from the smallest currents to one hump and falls behind it, at any temperature", () => {
  for (const T of [300, 350, 400, 450]) {
    const { y } = chart("betaIc", { T }).curves[0];
    const hump = Array.from(y).indexOf(Math.max(...Array.from(y)));
    expect(hump, `T = ${T} K`).toBeGreaterThan(y.length / 3);
    for (let i = 1; i < y.length; i++)
      expect(y[i] > y[i - 1], `T = ${T} K, point ${i}`).toBe(i <= hump);
  }
});

it("the reverse current of the collector is no part of B", () => {
  const { B, jE, jB, jC, jBC } = solved({ T: 450, UBE: 0.1 }).values;
  expect(jB).toBeLessThan(0);
  expect(jC! + jB!).toBeCloseTo(jE!, 12);
  const without = solved({ T: 450, UBE: 0, UCE: 4.9 }).values;
  expectClose(jBC, without.jC, 0.01);
  const AV = B! / (1 + B!);
  expectClose(jC! - jBC!, AV * (jE! - without.jE!), 0.01);
});

it("B rises with the current up to its highest value, in a hot transistor from the smallest currents on, too", () => {
  const gains = [0.03, 0.05, 0.1, 0.2, 0.3].map(
    (UBE) => solved({ T: 450, tau0: 1e-5, UBE }).values.B!,
  );
  expect(gains).toEqual(gains.toSorted((a, b) => a - b));
});
