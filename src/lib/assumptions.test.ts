import { expect, it } from "vitest";

import { reference } from "../../test/reference";
import { type Assumption, violated, warningsOf } from "./assumptions";
import { type ChangedConstants, constantsWith } from "./constants";
import { type Patch, settingsWith } from "./parameters";
import type { Simulation } from "./settings";

type Given = { sim: Simulation; from: Patch };
type Expected = {
  violated: Assumption[];
  warnings: { assumption: Assumption; constants: string[] }[];
};

const { cases } = reference<Given, Expected, { constants: ChangedConstants }>(
  "values-assumptions",
);

it.each(cases)("$name", ({ given: { sim, from }, constants, expected }) => {
  const settings = settingsWith(sim, from);
  expect({
    violated: violated(sim, settings, constantsWith(constants)),
    warnings: warningsOf(sim, settings, constants),
  }).toEqual(expected);
});
