import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import { type ChangedConstants, constantsWith, DEFAULTS } from "./constants";
import { DEVICES } from "./devices";
import { GUIDE } from "./guide";
import { allowed, changeByHand, limitOf } from "./limits";
import {
  INITIAL,
  type Patch,
  type Settings,
  settingsWith,
  SIMULATIONS,
} from "./parameters";
import { PRESETS } from "./presets";
import type { Simulation } from "./settings";

describe("a change by hand", () => {
  type Given = { sim: Simulation; from: Patch; patch: Patch };
  type Expected = { params: Patch; limit: string | null };
  const { cases } = reference<
    Given,
    Expected,
    { constants?: ChangedConstants }
  >("values-limits");

  it.each(cases)("$name", ({ given, expected, tolerance = 0, constants }) => {
    const { sim, from, patch } = given;
    const shown = settingsWith(sim, from);
    const { settings, limit } = changeByHand(
      sim,
      shown,
      { ...shown, ...patch } as Settings,
      constantsWith(constants ?? {}),
    );
    expectClose(settings, expected.params, tolerance, 1e-6);
    expect(limit ?? null).toBe(expected.limit);
  });

  it("takes an allowed setting exactly, and says nothing", () => {
    const wanted = settingsWith("junction", { U: 0.123456789 });
    expect(
      changeByHand("junction", INITIAL.junction, wanted, DEFAULTS),
    ).toEqual({ settings: wanted });
  });
});

describe("a setting from elsewhere", () => {
  type Given = { sim: Simulation; from: Patch };
  type Expected = { params: Patch; wanted: string[]; left: string[] };
  const { cases } = reference<
    Given,
    Expected,
    { constants?: ChangedConstants }
  >("values-settings");

  it.each(cases)("$name", ({ given, expected, tolerance = 0, constants }) => {
    const { sim, from } = given;
    const all = constantsWith(constants ?? {});
    const wished = settingsWith(sim, from);
    const settings = allowed(sim, wished, all);
    const limitsOf = (settings: Settings) =>
      DEVICES[sim].limits(DEVICES[sim].solve(settings as never, all) as never);
    expectClose(settings, settingsWith(sim, expected.params), tolerance, 1e-6);
    expect(limitsOf(wished)).toEqual(expected.wanted);
    expect(limitsOf(settings)).toEqual(expected.left);
    expect(allowed(sim, settings, all)).toBe(settings);
  });
});

it.each(SIMULATIONS)("allows every preset and step of the guide: %s", (sim) => {
  const sets = [
    ...Object.values(PRESETS[sim]).map(({ set }) => set),
    ...GUIDE[sim].flatMap(({ set, before }) => (before ? [set, before] : set)),
  ];
  for (const set of sets)
    expect(limitOf(sim, settingsWith(sim, set), DEFAULTS)).toBeUndefined();
});
