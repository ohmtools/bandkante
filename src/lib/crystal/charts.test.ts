import { describe, expect, test } from "vitest";

import type { Line } from "~/lib/chart";
import type { Both } from "~/lib/language";
import { say } from "~/lib/texts";
import { expectClose, reference } from "../../../test/reference";

import { charts } from "./charts";
import { type Given, solved } from "./testing";

type Name = keyof typeof charts;

const german = { language: "de", log: true } as const;
const english = { language: "en", log: true } as const;

/** On the straight line between its neighbours, in logarithms as it is drawn */
function on({ x, y }: Line, place: number): number {
  const next = Array.from(x).findIndex((other) => other >= place * (1 - 1e-9));
  if (next <= 0) return y[Math.max(next, 0)];
  const share = (place - x[next - 1]) / (x[next] - x[next - 1]);
  return y[next - 1] ** (1 - share) * y[next] ** share;
}

const describedIn = (chart: Name, given: Given) => {
  const state = solved(given);
  const [de, en] = [german, english].map((options) =>
    say(options.language, "chartDescription", {
      name: say(options.language, `charts.${chart}`),
      values: charts[chart](state, options).values,
    }),
  );
  return { de, en };
};

describe("reference values", () => {
  interface Expected {
    description: Both;
    note?: Both;
    point?: [number, number];
    curves?: Record<string, number[]>;
    bars?: Record<string, number>;
    highlighted?: string;
  }
  const NAMES: Record<string, string | undefined> = {
    n: "n",
    p: "p",
    ni: "n_i",
    sigma: undefined,
    vn: "Elektronen",
    vp: "Löcher",
    mun: "μ_n",
    mup: "μ_p",
  };
  test.each(reference<Given, Expected>("crystal-charts").cases)(
    "$name",
    ({ name, given, expected, tolerance }) => {
      const chart = name.split(",")[0] as Name;
      expect(describedIn(chart, given)).toEqual(expected.description);

      const drawn = charts[chart](solved(given), german);
      expect(drawn.note).toBe(expected.note?.de);
      expect(charts[chart](solved(given), english).note).toBe(
        expected.note?.en,
      );
      if (expected.point && drawn.point)
        expectClose([drawn.point.x, drawn.point.y], expected.point, tolerance!);

      const { T, E, N, ...curves } = expected.curves ?? {};
      const places = T?.map((kelvins) => 1000 / kelvins) ?? E ?? N;
      for (const [key, values] of Object.entries(curves)) {
        const curve = drawn.curves.find(({ name }) => name === NAMES[key])!;
        const isPoint = (place: number) =>
          Array.from(curve.x).some((x) => Math.abs(x / place - 1) < 1e-9);
        places.forEach((place, i) => {
          const room = isPoint(place) ? tolerance! : 0.025;
          expectClose(on(curve, place), values[i], room, 0, `${key} ${place}`);
        });
      }

      if (expected.bars) {
        const bars = drawn.bars!.map(({ name, value }) => [name, value]);
        expect(Object.fromEntries(bars)).toEqual(expected.bars);
        const current = drawn.bars!.filter(({ isCurrent }) => isCurrent);
        expect(current.map(({ name }) => name)).toEqual([expected.highlighted]);
      }
    },
  );
});

describe("titles, notes and looks", () => {
  interface Expected {
    titles: { x: string; y: string };
    note?: string;
    legend: string[];
    curves: { name?: string; colour: string; width: number; dashed?: true }[];
  }
  const { cases } = reference<Given, Expected, { sim: string; chart: Name }>(
    "pictures-charts",
  );
  test.each(cases.filter(({ sim }) => sim === "crystal"))(
    "$name",
    ({ chart, given, expected }) => {
      const drawn = charts[chart](solved(given), german);
      expect({ x: drawn.x.title, y: drawn.y.title }).toEqual(expected.titles);
      expect(drawn.note).toBe(expected.note);
      const looks = drawn.curves.map(({ name, colour, width = 2, dashed }) => ({
        ...(name && { name }),
        colour,
        width,
        ...(dashed && { dashed }),
      }));
      expect(looks).toEqual(
        expected.curves.map(({ name, colour, width, dashed }) => ({
          ...(name && { name }),
          colour,
          width,
          ...(dashed && { dashed }),
        })),
      );
    },
  );
});

describe("the point", () => {
  const dopings: Given[] = [
    {},
    { ND: 0, NA: 3e15 },
    { ND: 2e16, NA: 1e16 },
    { ND: 0 },
  ];
  const settings = (["Si", "Ge", "GaAs"] as const).flatMap((material) =>
    dopings.flatMap((doping) =>
      [0, 1, -20].map((U) => ({ material, ...doping, U })),
    ),
  );
  test.each(settings)("lies on the curve of the majorities: %o", (given) => {
    const name = (given.NA ?? 0) > (given.ND ?? 1e16) ? 1 : 0;
    for (const chart of ["drift", "mobility"] as const) {
      const { point, curves } = charts[chart](solved(given), german);
      expectClose(point!.y, on(curves[name], point!.x), 0.02);
    }
  });

  test("lies on the only curve in both charts over T, also under light", () => {
    for (const chart of ["densityT", "sigmaT"] as const) {
      const state = solved({ T: 400, light: 0.7 });
      const { point, curves } = charts[chart](state, german);
      expectClose(point!.y, on(curves[0], point!.x), 0.02);
    }
  });
});

test("without carriers every curve is 0 and the axis has both ends", () => {
  const state = solved({ material: "SiO2", U: 5 });
  for (const name of ["densityT", "sigmaT", "drift", "mobility"] as const) {
    const { y, curves } = charts[name](state, german);
    expect(curves.flatMap((curve) => Array.from(curve.y))).not.toContainEqual(
      expect.not.closeTo(0, 12),
    );
    expect(y.from).toBeGreaterThan(0);
    expect(y.to).toBeGreaterThan(y.from!);
  }
});

test("the charts over T say that they are without light, only under light that works", () => {
  for (const name of ["densityT", "sigmaT"] as const) {
    const noteOf = (given: Given) => charts[name](solved(given), german).note;
    expect(noteOf({ light: 0.3 })).toBe("ohne Licht");
    expect(noteOf({ light: 0.3, hnu: 1 })).toBeUndefined();
    expect(noteOf({})).toBeUndefined();
  }
});

test("every bar of the band gaps ends inside the chart, a changed one, too", () => {
  const state = solved({ constants: { Wg_AlN: 12 } });
  const { bars, y } = charts.gaps(state, german);
  const highest = Math.max(...bars!.map(({ value }) => value));
  expect(highest).toBe(12);
  expect(y.to ?? Infinity).toBeGreaterThanOrEqual(highest);
});

test("the conductivity over T uses its chart, so that one sees it fall with T as the effect ptc says (p. 73)", () => {
  const { curves, y } = charts.sigmaT(solved({ ND: 1e16, T: 300 }), german);
  const sigma = Array.from(curves[0].y);
  const [least, most] = [Math.min(...sigma), Math.max(...sigma)];
  const decades = Math.log10((y.to ?? most) / (y.from ?? least));
  expect(Math.log10(most / least) / decades).toBeGreaterThan(0.3);
});
