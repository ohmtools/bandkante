import { expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import { between } from "./between";
import { type ChangedConstants, constantsWith, DEFAULTS } from "./constants";
import { easeInOut } from "./ohmtools/motion";
import { type Patch, settingsWith } from "./parameters";
import type { Simulation } from "./settings";

interface Way {
  sim: Simulation;
  from: Patch;
  to: Patch;
  k: number;
  constants?: ChangedConstants;
}

const { cases } = reference<Way | { time: number }, Patch | { k: number }>(
  "app-glide",
);

it.each(cases)("$name", ({ given, expected, tolerance = 0 }) => {
  if ("time" in given)
    return expectClose({ k: easeInOut(given.time) }, expected, tolerance);
  const { sim, from, to, k, constants = {} } = given;
  const [start, end] = [settingsWith(sim, from), settingsWith(sim, to)];
  const at = between(sim, start, end, k, constantsWith(constants));
  expectClose(at, expected, tolerance);
});

it("is exactly the end at the end", () => {
  const start = settingsWith("junction", { U: -10 });
  const end = settingsWith("junction", { U: 0.6 });
  expect(between("junction", start, end, 1, DEFAULTS)).toBe(end);
  expect(between("junction", start, end, 0, DEFAULTS)).toBe(start);
});
