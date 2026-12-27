import { describe, expect, it } from "vitest";

import { scaleOf } from "~/components/chart/scale";
import type { Curve } from "~/lib/chart";

import { expectClose, reference } from "../../../test/reference";
import { mosfet } from ".";
import { type Given, solved } from "./testing";

const chart = (name: string, given: Given = {}, log = false) =>
  mosfet.charts[name](solved(given), { language: "de", log });

const finite = ({ x, y }: Curve) =>
  Array.from(x, (at, i) => [at, y[i]]).filter(([, height]) =>
    Number.isFinite(height),
  );
const line = (given: Given) =>
  chart("output", given).curves.find(({ name }) => name === "U_DSsat")!;

describe("texts and looks", () => {
  const { cases } = reference<
    Given,
    {
      titles: { x: string; y: string };
      description: string;
      note?: string;
      curves: (Pick<Curve, "name" | "colour" | "width" | "dashed"> & {
        y: unknown;
      })[];
    },
    { sim: string; chart: string; log?: boolean }
  >("pictures-charts");

  it.each(cases.filter(({ sim }) => sim === "mosfet"))(
    "$name",
    ({ given, chart: name, log, expected }) => {
      const { x, y, values, note, curves } = chart(name, given, log);
      expect({ x: x.title, y: y.title }).toEqual(expected.titles);
      expect(note).toBe(expected.note);
      const shown = expected.description.replace(/^.*?\. /, "");
      expect(values.replaceAll("_", "")).toBe(shown);
      expect(curves.map(({ x, y, ...look }) => look)).toEqual(
        expected.curves.map(({ y, ...look }) => look),
      );
    },
  );
});

describe("the operating point lies on its curve", () => {
  const onCurve = (name: string, given: Given, log: boolean) => {
    const { point, curves } = chart(name, given, log);
    const curve = curves.find(({ width }) => width === 2)!;
    const i = Array.from(curve.x).indexOf(point!.x);
    expect(curve.y[i]).toBe(point!.y);
  };

  it.each(["nfet", "pfet"] as const)("of a %s", (type) => {
    for (const UDS of [0.01, 0.05, -0.05, 0.13, 1])
      for (const log of [false, true]) {
        onCurve("output", { type, UDS }, log);
        onCurve("transfer", { type, UDS }, log);
        onCurve("gateCaps", { type, UDS }, log);
      }
    for (const UGS of [-2, 0.123, 1]) onCurve("cv", { type, UGS }, false);
  });

  it("with the substrate diode in it", () => {
    const { values } = solved({ UGS: -1, UDS: -0.6 });
    const { point } = chart("transfer", { UGS: -1, UDS: -0.6 });
    expect(point!.y).toBe(values.ID);
    expectClose(point!.y, -values.IBD, 1e-4);
  });
});

it("the curve of g_m goes below 0 where source and drain are swapped", () => {
  const { settings, values } = solved({ UDS: -0.4 });
  const [, { name, x, y }] = chart("transfer", { UDS: -0.4 }).curves;
  expect(name).toBe("g_m · 0,5 V");
  expect(values.gm).toBeLessThan(0);
  expect(y[Array.from(x).indexOf(settings.UGS)]).toBe(0.5 * values.gm);
});

describe("the line of U_DSsat", () => {
  it("does not depend on the operating point's U_DS", () => {
    const { x, y } = line({ UDS: 1 });
    for (const UDS of [-0.5, 0, 0.3, 5])
      expect(line({ UDS })).toMatchObject({ x, y });
  });

  it("ends where the limits do", () => {
    for (const UGS of [0.8, 1.1]) {
      const given = { L: 5e-6, UGS };
      const { x, y } = line(given);
      const points = finite(line(given));
      expect(points.length).toBeGreaterThan(5);
      expect(points.length).toBeLessThan(x.length);
      const last = points.length - 1;
      const settingAt = (i: number): Given => {
        const gate = UGS + 0.4 - (x.length - 1 - i) / 50;
        return { ...given, UGS: gate, UDS: x[i] };
      };
      expect(solved(settingAt(last)).values.ID).toBeCloseTo(y[last], 12);
      expect(mosfet.limits(solved(settingAt(last)))).toEqual([]);
      expect(mosfet.limits(solved(settingAt(last + 1)))).toEqual(["current"]);
    }
  });

  it("is not there without a channel", () => {
    expect(finite(line({ UGS: -0.6 }))).toEqual([]);
  });
});

describe("logarithmic axes", () => {
  it("keep the smallest currents", () => {
    const { y } = chart("transfer", { T: 250, UGS: -2 }, true).point!;
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(1e-20);
  });

  it("of the output begin where currents are, not at that of U_DS = 0", () => {
    for (const UDS of [1, 0])
      expect(chart("output", { UDS }, true).y.from).toBeGreaterThan(1e-9);
  });

  it("have no transfer characteristic at U_DS = 0, but numbers that a transistor could carry", () => {
    const { curves, y } = chart("transfer", { UDS: 0 }, true);
    expect(finite(curves[0]).every(([, current]) => current === 0)).toBe(true);
    expect(y).toMatchObject({ from: 1e-12, to: 1e-3 });
    expect(chart("transfer", { UDS: 0 }).y).toMatchObject({
      from: 0,
      to: 1e-3,
    });
    expect(chart("transfer", { UDS: 0.01 }, true).y.to).toBeUndefined();
  });
});

it("large currents below U_DS = 0 may leave the picture, or they would flatten the family of curves", () => {
  const { y } = chart("output");
  expectClose(y.from, (-1.5 / 1.1) * y.to!, 1e-9);
});

it("a family of curves that lies above 0 begins at 0, not above its smallest current", () => {
  expect(chart("output", { UGS: -3, UBS: -3 }).y.from).toBe(0);
});

it("the transfer characteristic does not call the subthreshold swing S, which p. 219 has for the transconductance", () => {
  const { values } = chart("transfer", {});
  expect(values).toMatch(/ mV je Dekade,/);
  expect(values).not.toMatch(/\bS = /);
});

it("no curve of the gate capacitances leaves its axis, however much the overlaps count", () => {
  const { y, curves, point } = chart("gateCaps", {
    L: 2e-5,
    dox: 2e-6,
    NA: 1e16,
    UGS: 0.7,
    UDS: -0.6,
  });
  const { shareOf } = scaleOf(
    y,
    curves.flatMap(({ y }) => Array.from(y)),
    point!.y,
    { isUpright: true },
  );
  for (const curve of curves)
    for (const [UDS, height] of finite(curve))
      expect(shareOf(height), `${curve.name} at ${UDS} V`).toBeLessThan(1.001);
});
