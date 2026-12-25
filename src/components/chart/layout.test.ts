import { describe, expect, it } from "vitest";

import type { Chart, Line } from "~/lib/chart";

import { expectClose, reference } from "../../../test/reference";
import { type Layout, layoutOf } from "./layout";

type Numbers = [text: string, at: number][];

interface Expected {
  x: Numbers;
  y: Numbers;
  legend: string[];
  curves: (number | null)[][];
}

/** Height of a curve at 21 even places over the area, `null` where it has none in there */
function heightsOf(layout: Layout, line: Line) {
  const { area } = layout;
  const { x, y } = layout.wayOf(line);
  const HAIR = 1e-6;
  return Array.from({ length: 21 }, (_, k) => {
    const at = area.left + (k / 20) * (area.right - area.left);
    const i = x.findIndex(
      (from, i) =>
        from <= at + HAIR &&
        x[i + 1] >= at - HAIR &&
        !Number.isNaN(y[i] + y[i + 1]),
    );
    if (i < 0) return null;
    const share = (at - x[i]) / (x[i + 1] - x[i] || 1);
    const height = y[i] + (y[i + 1] - y[i]) * share;
    const isInside = height > area.top - 0.5 && height < area.bottom + 0.5;
    return isInside ? height : null;
  });
}

const inWords = ({ area, zero, guides, below, legend, ...rest }: Layout) => ({
  area: [area.left, area.top, area.right, area.bottom],
  x: rest.x.map(({ text, at }) => [text, at]),
  y: rest.y.map(({ text, at }) => [text, at]),
  zero,
  guides,
  below,
  legend: legend.map(({ name }) => name),
  point: rest.point && { ...rest.point, foot: rest.foot },
});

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
