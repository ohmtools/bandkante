import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import {
  type Patch,
  settingsWith,
  SIMULATIONS,
  type Values,
} from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { withoutSubscripts } from "~/lib/subscripts";

import { expectClose, reference } from "../../../test/reference";
import { type AxisName, axesOf, axisOf, PAIRS, stepped } from "./axes";

describe("an axis of the map", () => {
  type Names = { name: string; title: string; short: string };
  type Expected = {
    at: number[];
    values: number[];
    here: number;
    ends: [string, string];
    value: string;
    de: Names;
    en: Names;
    steps: { keys: number; changes: Record<string, number> }[];
  };
  const { cases } = reference<
    Patch,
    Expected,
    { sim: Simulation; axis: AxisName; other: AxisName }
  >("pictures-axes");

  it.each(cases)("$name", ({ sim, axis: name, other, given, expected }) => {
    const settings = settingsWith(sim, given);
    const axis = axisOf(sim, name, other, settings, DEFAULTS);
    const { scale, read, written, symbol, unit } = axis;
    const value = read(settings);
    expectClose(expected.at.map(scale.valueAt), expected.values, 1e-6, 1e-12);
    expectClose(scale.shareOf(value), expected.here, 0, 1e-6);
    expect([0, 1].map((end) => written(scale.valueAt(end), "de"))).toEqual(
      expected.ends,
    );
    expect(written(value, "de")).toBe(expected.value);
    for (const language of ["de", "en"] as const) {
      const name = withoutSubscripts(axis.name(language));
      expect({
        name,
        title: `${name} in ${unit}`,
        short: `${withoutSubscripts(symbol)} in ${unit}`,
      }).toEqual(expected[language]);
    }
    for (const { keys, changes } of expected.steps) {
      let now = settings;
      for (let i = 0; i < Math.abs(keys); i++)
        now = stepped(axis, now, keys > 0 ? 1 : -1);
      const changed = Object.entries(now).filter(
        ([name, value]) => value !== (settings as Values)[name],
      );
      expectClose(Object.fromEntries(changed), changes, 1e-6, 1e-12);
      expect(changed).toHaveLength(Object.keys(changes).length);
    }
  });
});

it.each(SIMULATIONS)(
  "%s: each pair of axes stands once in the menu",
  (simulation) => {
    const pairs = PAIRS[simulation].map((pair) => [...pair].sort());
    for (const [x, y] of pairs) expect(x).not.toBe(y);
    expect(new Set(pairs.map(String)).size).toBe(pairs.length);
  },
);

/** Every axis that begins with "none", of every pair */
const withNone = SIMULATIONS.flatMap((simulation) =>
  PAIRS[simulation].flatMap((pair) =>
    [0, 1].map((side) => {
      const settings = settingsWith(simulation, {});
      const axis = axesOf(simulation, pair, settings, DEFAULTS)[side];
      return {
        of: `${simulation}, ${pair[side]} of ${pair.join()}`,
        axis,
        settings,
      };
    }),
  ),
).filter(({ axis }) => axis.scale.none > 0);

it.each(withNone)(
  "the smallest value comes right after none and right before it: $of",
  ({ axis, settings }) => {
    const none = axis.set(settings, 0);
    const least = stepped(axis, none, 1);
    const more = stepped(axis, least, 1);
    expect(axis.read(least)).toBe(axis.scale.min);
    expect(axis.read(more)).toBeGreaterThan(axis.scale.min);
    const back = stepped(axis, more, -1);
    expect(axis.read(back) / axis.scale.min).toBeCloseTo(1, 9);
    expect(stepped(axis, back, -1)).toEqual(none);
    expect(stepped(axis, none, -1)).toEqual(none);
  },
);

it("a step along one axis keeps the exact value of the other, also at the edge of what is allowed", () => {
  const settings = settingsWith("bipolar", { NE: 3e17, NB: 3e17, UCE: 5 });
  const [x] = axesOf("bipolar", ["UCE", "NB"], settings, DEFAULTS);
  const { UCE, ...others } = stepped(x, settings, -1) as Values;
  expect(UCE).toBeLessThan(4.6);
  expect(others).toEqual({ ...settings, UCE: undefined });
});

it.each<[AxisName, AxisName]>([
  ["UBE", "UBC"],
  ["UBC", "UBE"],
])("steps along %s beside %s and back leave 0 V between them", (...pair) => {
  const settings = settingsWith("bipolar", { UBE: 0.46, UCE: 0 });
  const [axis] = axesOf("bipolar", pair, settings, DEFAULTS);
  for (const count of [1, 2, 7]) {
    let now = settings;
    for (let i = 0; i < 2 * count; i++)
      now = stepped(axis, now, i < count ? -1 : 1);
    expect((now as Values).UCE).toBe(0);
  }
});

it("a step up never lowers U_BC, not beyond the end of its axis either", () => {
  const settings = settingsWith("bipolar", { UCE: -1 });
  const [, axis] = axesOf("bipolar", ["UBE", "UBC"], settings, DEFAULTS);
  expect(axis.read(settings)).toBeCloseTo(1.65);
  const next = stepped(axis, settings, 1);
  expect(axis.read(next)).toBeGreaterThanOrEqual(axis.read(settings));
});
