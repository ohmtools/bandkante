import { describe, expect, it } from "vitest";

import type { Chart } from "~/lib/chart";

import { expectClose, reference } from "../../../test/reference";
import { layoutOf } from "./layout";
import { scaleOf } from "./scale";
import { heightsOf, inWords } from "./testing";

type Numbers = [text: string, at: number][];

interface Expected {
  x: Numbers;
  y: Numbers;
  legend: string[];
  curves: (number | null)[][];
}

describe("a chart puts what it gets where the reference has it", () => {
  type Given = {
    x: Chart["x"];
    y: Chart["y"];
    curves: { name?: string; x: number[]; y: (number | null)[] }[];
    point?: Chart["point"];
    guides?: { x?: number; y?: number; text: string; low?: boolean }[];
  };
  const { cases } = reference<
    Given,
    Expected,
    { size: [width: number, height: number] }
  >("pictures-chart-layout");

  const chartOf = ({ x, y, curves, point, guides = [] }: Given): Chart => ({
    x,
    y,
    curves: curves.map((curve) => ({
      ...curve,
      y: curve.y.map((value) => value ?? NaN),
      colour: "foreground",
    })),
    point: point ?? null,
    guides: guides.map((guide) => ({
      axis: guide.x === undefined ? "y" : "x",
      at: (guide.x ?? guide.y)!,
      text: guide.text,
      isLow: guide.low ?? false,
    })),
    values: "",
  });

  it.each(cases.filter(({ given }) => "curves" in given))(
    "$name",
    ({ given, expected, tolerance, size: [width, height] }) => {
      const chart = chartOf(given);
      const layout = layoutOf(chart, { width, height });
      const { curves, ...others } = expected;
      expectClose(inWords(layout), others, 0, tolerance);
      expect(layout.x).toHaveLength(others.x.length);
      expect(layout.y).toHaveLength(others.y.length);
      expect(layout.legend).toHaveLength(others.legend.length);
      expectClose(
        chart.curves.map((curve) => heightsOf(layout, curve)),
        curves,
        0,
        tolerance,
      );
    },
  );
});

describe("numbers at an axis", () => {
  type Given = { from: number; to: number; log?: boolean };
  const { cases } = reference<Given, string[]>("pictures-chart-layout");

  // From 5 to 5 has no numbers: such an axis gets an extent, as "flat" says above.
  it.each(
    cases.filter(({ given }) => "from" in given && given.from !== given.to),
  )("$name", ({ given: { from, to, log = false }, expected }) => {
    const ends = log ? { from: 10 ** from, to: 10 ** to } : { from, to };
    const { ticks } = scaleOf({ title: "", log, ...ends }, [], NaN);
    expect(ticks.map(({ text }) => text)).toEqual(expected);
  });
});

it("an axis with powers of ten that holds fewer than two of them has the numbers between them", () => {
  const numbers = (from: number, to: number) =>
    scaleOf({ title: "", log: true }, [from, to], NaN).ticks.map(
      ({ text }) => text,
    );
  expect(numbers(3, 500)).toEqual(["10¹", "10²"]);
  expect(numbers(2.1e3, 9.7e3)).toEqual([
    "4\u202f000",
    "6\u202f000",
    "8\u202f000",
  ]);
  expect(numbers(2.1e3, 4e4)).toEqual([
    "5\u202f000",
    "10\u202f000",
    "20\u202f000",
  ]);
  expect(numbers(2e-6, 9e-6)).toEqual(["2·10⁻⁶", "5·10⁻⁶"]);
});

it("a curve that leaves the axes is steep: it never runs along their edge", () => {
  const chart: Chart = {
    x: { title: "", from: 0, to: 4 },
    y: { title: "", log: true, from: 1, to: 100 },
    curves: [
      { x: [0, 1, 2, 3, 4], y: [10, 1e5, 1e9, 1e-3, 1e-5], colour: "ring" },
    ],
    point: null,
    guides: [],
    values: "",
  };
  const layout = layoutOf(chart, { width: 300, height: 190 });
  const [inside, ...outside] = layout.wayOf(chart.curves[0]).y;
  const { top, bottom } = layout.area;
  expect(inside).toBe((top + bottom) / 2);
  expect(outside.map((y) => (y < top ? top - y : y - bottom))).toEqual(
    outside.map(() => expect.toSatisfy((beyond: number) => beyond > 100)),
  );
});

it("a curve that ends where the limits do is in the picture up to its end", () => {
  const chart: Chart = {
    x: { title: "", from: 0, to: 5 },
    y: { title: "", log: true },
    curves: [{ x: [0, 1, 2, 3, 4], y: [NaN, 500, 8, 5, 2], colour: "ring" }],
    point: null,
    guides: [],
    values: "",
  };
  const layout = layoutOf(chart, { width: 300, height: 190 });
  const heights = layout.wayOf(chart.curves[0]).y.slice(1);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(layout.area.top);
});
