import { expect, it } from "vitest";

import { reference } from "../../test/reference";
import { DEFAULTS } from "./constants";
import { DEVICES } from "./devices";
import { GUIDE } from "./guide";
import { INITIAL, type Patch, settingsWith, SIMULATIONS } from "./parameters";
import { presetOf, PRESETS } from "./presets";
import type { Simulation } from "./settings";

const { cases } = reference<
  { sim: Simulation; params: Patch },
  { preset: string | null }
>("app-presets");

it.each(cases)("$name", ({ given: { sim, params }, expected }) => {
  expect(presetOf(sim, settingsWith(sim, params)) ?? null).toBe(
    expected.preset,
  );
});

it.each(SIMULATIONS)("sets what its line says: %s", (simulation) => {
  const presets = Object.values(PRESETS[simulation]);
  expect(presets.length).toBeGreaterThanOrEqual(4);
  expect(presets.length).toBeLessThanOrEqual(7);
  expect(settingsWith(simulation, presets[0].set)).toEqual(INITIAL[simulation]);
  for (const { set, name, line, case: effect } of presets) {
    const settings = settingsWith(simulation, set);
    expect(name.de && name.en && line.de && line.en).toBeTruthy();
    expect(
      DEVICES[simulation].solve(settings as never, DEFAULTS).case,
      name.en,
    ).toBe(effect);
  }
});

it("the tunnel diode is of germanium, in the presets and in the guide (p. 174)", () => {
  const step = GUIDE.junction.find(({ key }) => key === "tunnel")!;
  for (const { set } of [PRESETS.junction.tunnel, step])
    expect(settingsWith("junction", set!)).toMatchObject({ material: "Ge" });
});
