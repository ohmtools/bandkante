import { describe, expect, it } from "vitest";

import { layoutOf } from "~/components/chart/layout";
import { heightsOf, inWords } from "~/components/chart/testing";
import type { Chart } from "~/lib/chart";
import { constantsWith, DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { solved } from "~/lib/devices";
import { type Patch, settingsWith, SIMULATIONS } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { withoutSubscripts } from "~/lib/subscripts";
import { say } from "~/lib/texts";

import { expectClose, reference } from "../../../test/reference";
import {
  chartOf,
  chartsOf,
  currentOverTime,
  isLogAtFirst,
  nameOf,
} from "./charts";

const stateOf = (
  simulation: Simulation,
  given: Patch = {},
  constants = DEFAULTS,
): State => solved(simulation, settingsWith(simulation, given), constants);

const chart = (state: State, key: string, log = isLogAtFirst(key)) =>
  chartOf(state, { chart: key, language: "de", log })!;

const SIZE = { width: 300, height: 190 };

describe("the charts of the simulations stand as the reference has them", () => {
  type Expected = Record<string, unknown> & {
    titles: { x: string; y: string };
    description: string;
    note?: string;
    x: unknown[];
    y: unknown[];
    legend: string[];
    curves: (Partial<Chart["curves"][number]> & { y: (number | null)[] })[];
    bars?: {
      name: string;
      x: number;
      y: number;
      width: number;
      current?: boolean;
    }[];
  };
  const { cases } = reference<
    Patch,
    Expected,
    {
      sim: Simulation;
      chart: string;
      log?: boolean;
      size: [width: number, height: number];
    }
  >("pictures-charts");

  it.each(cases)(
    "$name",
    ({ sim, chart: key, log, given, expected, tolerance, size }) => {
      const drawn = chart(stateOf(sim, given), key, log ?? true);
      const [width, height] = size;
      const layout = layoutOf(drawn, { width, height });
      const {
        titles,
        description,
        note,
        curves,
        bars = [],
        ...rest
      } = expected;

      expect({ x: drawn.x.title, y: drawn.y.title }).toEqual(titles);
      const name = say("de", nameOf(key));
      expect(withoutSubscripts(`${name}. ${drawn.values}`)).toBe(
        withoutSubscripts(description),
      );
      expect(drawn.note).toBe(note);

      expectClose(inWords(layout), rest, 0, tolerance);
      expect(layout.x).toHaveLength(rest.x.length);
      expect(layout.y).toHaveLength(rest.y.length);
      expect(layout.legend).toHaveLength(rest.legend.length);

      const looks = ({
        name,
        colour,
        width = 2,
        dashed = false,
      }: Partial<Chart["curves"][number]>) => ({ name, colour, width, dashed });
      expect(drawn.curves.map(looks)).toEqual(curves.map(looks));
      expectClose(
        drawn.curves.map((curve) => heightsOf(layout, curve)),
        curves.map(({ y }) => y),
        0,
        tolerance,
      );
      expectClose(
        layout.bars.map(({ x, y, width }, i) => ({
          name: drawn.bars![i].name,
          current: drawn.bars![i].isCurrent || undefined,
          x,
          y,
          width,
        })),
        bars.map((bar) => ({ current: undefined, ...bar })),
        0,
        tolerance,
      );
    },
  );
});

it("a derivative has a prime in every text of a chart, no apostrophe", () => {
  for (const simulation of SIMULATIONS)
    for (const key of chartsOf(simulation))
      for (const log of [false, true]) {
        const drawn = chart(stateOf(simulation, { UBE: 0.6 }), key, log);
        expect(JSON.stringify(drawn), key).not.toMatch(/\w'/);
      }
});

const lowerEnd = (state: State, key: string) => {
  const { y, area } = layoutOf(chart(state, key, true), SIZE);
  const [least] = y;
  return `${least.text} ${Math.round(area.bottom - least.at)} px above the end`;
};

describe("where a logarithmic axis begins", () => {
  it.each([
    { material: "Si" },
    { material: "GaAs", light: 0.01 },
    { material: "Ge", light: 1 },
    { metal: true, light: 0.05 },
  ] as const)(
    "is no matter of how near the current comes to 0: diode with %o",
    (given) => {
      const voltages = [-16, -3, -0.5, -0.02, 0, 0.02, 0.15, 0.24, 0.31, 0.45];
      const ends = voltages.map((U) =>
        lowerEnd(stateOf("junction", { ...given, U }), "iv"),
      );
      expect([...new Set(ends)]).toHaveLength(1);
    },
  );

  it("nor is it for the transistor, whose collector current passes 0 in saturation", () => {
    const ends = [0.5, 1, 2, 5, 8].map((UCE) =>
      lowerEnd(stateOf("bipolar", { UCE }), "output"),
    );
    expect([...new Set(ends)]).toHaveLength(1);
  });
});

describe("a shadow", () => {
  const placeIn = (now: State, shadow: State) =>
    layoutOf(chart(now, "iv"), SIZE).placeOf(chart(shadow, "iv").point!);

  it.each([
    ["of GaAs", { material: "GaAs", U: 0.9 }, DEFAULTS],
    ["with a wider gap", { U: 0.9 }, constantsWith({ Wg_Si: 1.5 })],
  ] as const)("%s stands at its real voltage", (_, given, constants) => {
    const now = stateOf("junction", { U: 0.9 });
    const own = layoutOf(chart(now, "iv"), SIZE).point!;
    const shadow = stateOf("junction", given, constants);
    expect(placeIn(now, shadow)!.x).toBeCloseTo(own.x, 6);
  });

  it("beyond the axis has no point", () => {
    const shadow = stateOf("junction", { material: "GaAs", U: 1.2 });
    expect(placeIn(stateOf("junction"), shadow)).toBeNull();
  });
});

describe("the text of a guide", () => {
  const tunnel = { material: "GaAs", NA: 1e19, ND: 1e19, U: -6 } as const;
  const STATES: [Simulation, Patch, string][] = [
    ["junction", {}, "freq"],
    ["junction", { material: "GaAs", U: 0.9 }, "freq"],
    ["junction", {}, "invC2"],
    ["junction", tunnel, "invC2"],
    ["junction", { ...tunnel, U: 0 }, "invC2"],
    ["bipolar", {}, "betaF"],
    ["bipolar", { type: "pnp", UCE: 1 }, "betaF"],
    ["bipolar", { UBE: 0.75, WB: 0.2e-4 }, "output"],
  ];
  it.each(STATES)(
    "lies neither on a curve nor on the operating point, nor on the line of another: %s, %o, %s",
    (simulation, given, key) => {
      const drawn = chart(stateOf(simulation, given), key, false);
      expect(drawn.guides.length).toBeGreaterThan(0);
      for (const width of [240, 262, 300, 340, 500]) {
        const layout = layoutOf(drawn, { ...SIZE, width });
        for (const { text, at, end } of layout.guides) {
          const [left, right] = [end ? -1 : 0, end ? 0 : 1].map(
            (by) => at[0] + 6.6 * withoutSubscripts(text).length * by,
          );
          const [top, bottom] = [at[1] - 9, at[1] + 3];
          const isOn = (x: number, y: number, room = 0) =>
            x > left - room &&
            x < right + room &&
            y > top - room &&
            y < bottom + room;
          const where = `${text} at ${at.join()} of ${width}`;
          expect(left, where).toBeGreaterThanOrEqual(0);
          expect(right, where).toBeLessThanOrEqual(width);
          if (layout.point)
            expect(isOn(layout.point.x, layout.point.y, 6), where).toBe(false);
          for (const other of layout.guides)
            if (other.isUpright && other.text !== text && width >= 300)
              expect(isOn(other.line[0], at[1]), where).toBe(false);
          for (const curve of drawn.curves) {
            const { x, y } = layout.wayOf(curve);
            for (let i = 1; i < x.length; i++)
              for (const share of [0, 0.25, 0.5, 0.75])
                expect(
                  isOn(
                    x[i] + share * (x[i - 1] - x[i]),
                    y[i] + share * (y[i - 1] - y[i]),
                  ),
                  where,
                ).toBe(false);
          }
        }
      }
    },
  );
});

it("a chart begins where its curve does: what cannot be simulated takes no room", () => {
  const state = stateOf("junction", {
    material: "GaAs",
    NA: 1e19,
    ND: 1e19,
    U: 0,
  });
  const layout = layoutOf(chart(state, "invC2", false), SIZE);
  const { x, y } = layout.wayOf(chart(state, "invC2", false).curves[0]);
  const first = x[y.findIndex(Number.isFinite)];
  expect(first).toBeCloseTo(layout.area.left);
});

describe("the limits of the gain over f", () => {
  it("stand as two guides, one below the other", () => {
    const { guides, below } = layoutOf(
      chart(stateOf("bipolar"), "betaF"),
      SIZE,
    );
    expect(guides).toHaveLength(2);
    expect(Math.abs(guides[0].at[1] - guides[1].at[1])).toBeGreaterThanOrEqual(
      16,
    );
    expect(below).toEqual([]);
  });

  it("are named below the chart where the axis does not reach them", () => {
    const slow = stateOf("bipolar", { UBE: 0.2 });
    const { guides, below } = layoutOf(chart(slow, "betaF"), SIZE);
    expect(guides).toEqual([]);
    expect(below.join()).toMatch(/^f_β = [\d,]+ Hz$/);
  });
});

describe("current over time", () => {
  it("reaches the present moment, also between two computed ones", () => {
    const { curves } = currentOverTime(
      { x: [0, 1e-6, 2e-6], y: [80, -2, -1] },
      { until: 1.5e-6, now: -1.4, duration: 2e-6 },
      "de",
    );
    expectClose(curves[0].x, [0, 1, 1.5], 1e-9);
    expect(curves[0].y).toEqual([80, -2, -1.4]);
  });

  it("of stored charge ends some time after the diode has recovered, and names both times", () => {
    const line = { x: [0, 1e-6, 2e-6, 6e-6, 60e-6], y: [80, -5, -5, -0.1, 0] };
    const { x, curves, guides } = currentOverTime(
      line,
      { until: 60e-6, now: 0, duration: 60e-6, storage: 2e-6, recovery: 4e-6 },
      "de",
    );
    expect(x.to).toBeCloseTo(12, 9);
    expect(curves[0].x).toHaveLength(4);
    expect(guides.map(({ at, text }) => [text, Math.round(at)])).toEqual([
      ["t_s", 2],
      ["t_rr", 4],
    ]);
  });

  it.fails(
    "goes on to the end of the axis once the process has passed it",
    () => {
      const { x, curves } = currentOverTime(
        { x: [0, 1e-6, 2e-6, 6e-6, 60e-6], y: [80, -5, -5, -0.1, 0] },
        {
          until: 20e-6,
          now: 0,
          duration: 60e-6,
          storage: 2e-6,
          recovery: 4e-6,
        },
        "de",
      );
      expect(Array.from(curves[0].x).at(-1)).toBeCloseTo(x.to!, 9);
      const last = Array.from(curves[0].y).at(-1)!;
      expect(last).toBeGreaterThanOrEqual(-0.1);
      expect(last).toBeLessThanOrEqual(0);
    },
  );

  type Given = { t: number[]; j: number[]; until: number; ts: number | null };
  type Expected = { x: number[]; y: number[]; from: number; to: number };
  const { cases } = reference<Given, Expected>("pictures-chart-layout");

  it.each(cases.filter(({ given }) => "until" in given))(
    "$name",
    ({ given: { t, j, until, ts }, expected, tolerance }) => {
      const { x, y, curves, guides } = currentOverTime(
        { x: t.map((t) => t / 1e6), y: j },
        {
          until: until / 1e6,
          duration: 3e-6,
          storage: ts ? ts / 1e6 : undefined,
        },
        "de",
      );
      const [{ x: times, y: currents }] = curves;
      expectClose(
        { x: times, y: currents, from: y.from, to: y.to },
        expected,
        tolerance!,
      );
      expect(times).toHaveLength(expected.x.length);
      expect([x.from, x.to]).toEqual([0, 3]);
      expect(guides.map(({ at }) => at)).toEqual(ts ? [ts] : []);
    },
  );
});
