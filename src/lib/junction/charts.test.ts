import { describe, expect, test } from "vitest";

import type { Chart, Curve, Line } from "~/lib/chart";
import { scaleOf } from "~/lib/scales";

import { expectClose, reference } from "../../../test/reference";
import { junction } from ".";
import { changeAt } from "./charts";
import { constantsOf, type Given, settingsOf, solved } from "./testing";

const chart = (name: string, given: Given = {}, log = false): Chart =>
  junction.charts[name](solved(given), { language: "de", log });

const slider = (given: Given) =>
  scaleOf("junction", "U", settingsOf(given), constantsOf(given));

/** Straight between two points; none beside a gap */
function valueAt({ x, y }: Line, at: number): number {
  const i = Array.from(x).findIndex((place) => place >= at);
  if (x[i] === at || i <= 0) return y[i] ?? NaN;
  const share = (at - x[i - 1]) / (x[i] - x[i - 1]);
  return y[i - 1] + (y[i] - y[i - 1]) * share;
}

describe("curves", () => {
  type Expected = Partial<
    Record<"s" | "U" | "j" | "Cs" | "CD" | "f" | "gd" | "y", number[]> &
      Record<"fEdge" | "here" | "UD", number> & {
        marks: { mark: string; U: number }[];
      }
  >;
  const { cases } = reference<Given, Expected>("junction-charts");
  const having = (key: keyof Expected) =>
    cases.filter(({ expected }) => key in expected);

  test.each(having("s"))(
    "over the voltage: $name",
    ({ given, expected, tolerance }) => {
      const { s, U, j, Cs, CD } = expected;
      expectClose(
        U!.map((U) => 2 * slider(given).shareOf(U) - 1),
        s,
        1e-6,
        1e-6,
      );
      const states = U!.map((U) => solved({ ...given, U }));
      const read = (quantity: "j" | "Cs" | "CD") =>
        states.map((state) => {
          const value = state.values[quantity]!;
          const isGap = quantity === "CD" && state.settings.U < 0;
          return isGap || junction.limits(state).length ? null : value;
        });
      expectClose(read("j"), j, tolerance!, 1e-15);
      expectClose(read("Cs"), Cs, tolerance!);
      expectClose(read("CD"), CD, tolerance!);
    },
  );

  test.each(having("marks"))("$name", ({ given, expected, tolerance }) => {
    const { max } = slider(given);
    const marks = junction.marks(solved(given));
    expect(marks.map(({ name }) => name)).toEqual(
      expected.marks!.map(({ mark }) => mark),
    );
    marks.forEach(({ value }, i) =>
      expectClose(value, expected.marks![i].U, 0, tolerance! * max),
    );
  });

  test.each(having("f"))("$name", ({ given, expected, tolerance }) => {
    const { curves, guides } = chart("freq", given);
    const { f, gd, CD, fEdge } = expected;
    const read = ({ x, y }: Curve) =>
      f!.map((f) => y[Array.from(x).findIndex((at) => at > 0.999 * f)]);
    expectClose(read(curves[0]), gd, tolerance!);
    expectClose(read(curves[1]), CD, tolerance!);
    expectClose(guides[0].at, fEdge, tolerance!);
  });

  test.each(having("here"))("$name", ({ given, expected, tolerance }) => {
    const { curves, point, guides } = chart("invC2", given);
    const { U, y, here, UD } = expected;
    expectClose(
      U!.map((U) => valueAt(curves[0], U)),
      y,
      tolerance!,
    );
    expectClose(point!.y, here, tolerance!);
    expectClose(guides[0].at, UD, tolerance!);
  });
});

describe("texts and looks", () => {
  const { cases } = reference<
    Given,
    {
      titles: { x: string; y: string };
      description: string;
      note?: string;
      x: [string, number][];
      curves: (Pick<Curve, "name" | "colour" | "width" | "dashed"> & {
        y: unknown;
      })[];
      guides: { text: string }[];
    },
    { sim: string; chart: string; log?: boolean }
  >("pictures-charts");

  test.each(cases.filter(({ sim }) => sim === "junction"))(
    "$name",
    ({ given, chart: name, log, expected }) => {
      const { x, y, values, note, curves, guides } = chart(name, given, log);
      expect({ x: x.title, y: y.title }).toEqual(expected.titles);
      expect(note).toBe(expected.note);
      const shown = expected.description.replace(/^.*?\. /, "");
      expect(values.replaceAll("_", "")).toBe(shown);
      expect(curves.map(({ x, y, ...look }) => look)).toEqual(
        expected.curves.map(({ y, ...look }) => look),
      );
      expect(guides.map(({ text }) => text)).toEqual(
        expected.guides.map(({ text }) => text),
      );
      if (x.ticks)
        expect(x.ticks.map(({ text }) => text)).toEqual(
          expected.x.map(([text]) => text),
        );
    },
  );
});

describe("over the voltage", () => {
  const RESTS: Given[] = [
    {},
    { ND: 1e17 },
    { NA: 1e19, ND: 1e19, Wp: 1e-5, Wn: 1e-5 },
    { metal: true, ND: 1e16 },
    { material: "GaAs", light: 0.6 },
  ];

  test.each(RESTS)("curves are the steady states: %o", (rest) => {
    const curves = {
      j: chart("iv", rest).curves[0],
      Cs: chart("caps", rest).curves[0],
      CD: chart("caps", rest).curves[1],
    };
    for (const [quantity, { x, y }] of Object.entries(curves))
      Array.from(x, (U, i) => {
        const state = solved({ ...rest, U });
        const value = state.values[quantity as keyof typeof curves]!;
        const isAllowed = junction.limits(state).length === 0;
        expect(y[i], `${quantity} at ${U} V`).toBe(isAllowed ? value : NaN);
      });
  });

  test.each(["iv", "caps"])("%s ends where the slider stops", (name) => {
    const given = { NA: 1e19, ND: 1e19, Wp: 1e-5, Wn: 1e-5 };
    const [{ x, y }] = chart(name, given).curves;
    const allowed = Array.from(x).filter((_, i) => !Number.isNaN(y[i]));
    const last = Math.max(...allowed);
    expect(last).toBeLessThan(slider(given).max);
    expectClose(solved({ ...given, U: last }).values.j, 1e4, 1e-9);
    expect(solved({ ...given, U: last }).values.j).toBeLessThanOrEqual(1e4);
  });

  const POINTS: [string, Given][] = [
    ...["iv", "caps", "invC2"].flatMap((name) =>
      [-3, 0.72, 0.8, 1].map((U): [string, Given] => [name, { U }]),
    ),
    ["iv", { ND: 1e17, U: -11.85 }],
  ];

  test.each(POINTS)("the operating point lies on %s: %o", (name, given) => {
    const { point, curves } = chart(name, given);
    const { x, y } = curves[0];
    expect(y[Array.from(x).indexOf(given.U!)]).toBe(point!.y);
  });

  test("the characteristic keeps its bend at the breakdown", () => {
    const { x, y } = chart("iv", { ND: 1e17 }).curves[0];
    const { UBR } = solved({ ND: 1e17 }).values;
    const near = Array.from(x, (U, i) => ({ U: U / UBR!, j: y[i] })).filter(
      ({ U }) => Math.abs(U + 1) < 0.0015,
    );
    expect(near.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(near.at(-1)!.j)).toBeLessThan(1e-3 * Math.abs(near[0].j));
  });

  test("nothing is stored in reverse: C_D leaves the picture", () => {
    const { curves, y } = chart("caps");
    const [, { x, y: CD }] = curves;
    Array.from(x, (U, i) => U <= -1 && expect(CD[i]).toBeLessThan(y.from!));
  });

  test("a shadow of another material stands at its real voltages", () => {
    const { scale } = chart("iv").x;
    const { x } = chart("iv", { material: "GaAs" }).curves[0];
    expect(scale!(0.5)).toBe(slider({}).shareOf(0.5));
    expect(Math.max(...Array.from(x))).toBeCloseTo(1.05 * 1.43, 12);
  });
});

describe("1/C_s² reads U_D", () => {
  test.each([-3, 0, 0.72, 0.9])("at %d V", (U) => {
    const { curves, guides, point } = chart("invC2", { U });
    const [straight, dashed] = curves;
    const [end, UD] = Array.from(dashed.x);
    expectClose(UD, guides[0].at, 1e-12);
    expect(dashed.y[1]).toBe(0);
    expectClose(end, 0.95 * UD, 1e-12);
    expect(dashed.y[0]).toBe(straight.y[Array.from(straight.x).indexOf(end)]);
    expect(Math.max(...Array.from(straight.x))).toBe(Math.max(end, point!.x));
  });
});

describe("over the frequency", () => {
  test("nothing is lost to rounding at 1 Hz, and far beyond the corner it goes with the root", () => {
    const { tauD } = solved({ U: 0.4 });
    const x = 2 * Math.PI * tauD;
    expectClose(1 - 1 / changeAt(1, tauD), x ** 2 / 8, 0.01);
    expectClose(changeAt(1e12, tauD), Math.sqrt((x * 1e12) / 2), 1e-3);
  });
});

describe("formulas give what is shown", () => {
  const FROM: Given[] = [
    ...[-2, 0, 0.3, 0.6, 1].map((U) => ({ U })),
    { U: -2, light: 0.6 },
    { U: 0.6, ND: 1e14, Wn: 1e-4 },
    { U: -13.5, ND: 1e17 },
    { U: -0.1, NA: 1e19, ND: 1e19 },
    { U: 0.1, NA: 1e19, ND: 1e19 },
  ];
  const byParts = (given: Given) => {
    const { values, constants } = solved(given);
    const { q } = constants;
    const { Dp, pEdge, LpEff, Dn, nEdge, LnEff, jRLZ, jBR, jT, jph } =
      values as Record<string, number>;
    const injected = q * ((Dp * pEdge) / LpEff + (Dn * nEdge) / LnEff);
    return { j: values.j!, injected, others: { jRLZ, jBR, jT, jph } };
  };

  test.each(FROM)("the current: %o", (given) => {
    const { j, injected, others } = byParts(given);
    const { jRLZ, jBR, jT, jph } = others;
    const sum = injected + jRLZ + jBR + jT + jph;
    expect(Math.abs(sum - j)).toBeLessThanOrEqual(1e-9 * Math.abs(j));
  });

  test("each part carries most of the current somewhere", () => {
    for (const name of ["jRLZ", "jBR", "jT", "jph"] as const) {
      const shares = FROM.map(byParts).map(({ j, others }) =>
        j === 0 ? 0 : others[name] / j,
      );
      expect(Math.max(...shares), name).toBeGreaterThan(0.5);
    }
  });

  test.each<Given>([
    { metal: true },
    { metal: true, material: "Ge", ND: 1e14, T: 450 },
  ])("the barrier of a metal counts all electrons: %o", (given) => {
    const { values, constants, settings } = solved(given);
    const PhiB = constants[`PhiB_${settings.material}`];
    expectClose(
      values.UD,
      PhiB - values.UT! * Math.log(values.NLT! / values.nn0!),
      1e-9,
    );
  });
});

test("the dashed line to U_D starts on the curve of a GaAs Schottky diode, too", () => {
  const given = { material: "GaAs", metal: true, ND: 1e17, Wn: 3e-4 };
  const [, dashed] = chart("invC2", given as Given).curves;
  expect(dashed.y[0]).toBeGreaterThan(0);
});

test.each<Given>([
  { metal: true, ND: 1e16, U: 0.25 },
  { ND: 5e17, U: -5 },
  { material: "Ge", NA: 1e19, ND: 1e19, U: 0.1 },
])(
  "g_d stays as it is at any frequency where no minorities carry the current: %o",
  (given) => {
    const { values, tauD } = solved(given);
    expect(values.CD / tauD / values.gd).toBeLessThan(1e-3);
    const [gd] = chart("freq", given).curves;
    expect(Math.max(...Array.from(gd.y))).toBeLessThan(1.01);
  },
);

describe("U_D stands where the straight line of 1/C_s² meets the axis", () => {
  const expectOnLine = (given: Given) => {
    const { curves, guides } = chart("invC2", given);
    const [far, near] = [-3, -1].map((U) => valueAt(curves[0], U));
    expectClose(guides[0].at, -1 + (2 * near) / (far - near), 0.05);
  };

  test.each<Given>([{ U: -3 }, { U: 0.5 }, { ND: 1e15, T: 450, U: -1 }])(
    "%o",
    expectOnLine,
  );

  test.fails("while the reverse current heats the junction, too", () => {
    expectOnLine({ ND: 1e15, tau0: 1e-8, T: 450, U: -16 });
  });
});
