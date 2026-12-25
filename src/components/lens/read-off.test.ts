import { describe, expect, it } from "vitest";

import type { Simulation } from "~/lib/settings";

import { valuesAt } from "./read-off";
import { drawnLens, type Given } from "./testing";

/** The Fermi level that the picture names and the one that the read head measures from */
function levelsIn(simulation: Simulation, given: Given) {
  const { state, texts } = drawnLens(simulation, "bands", given);
  const drawn = texts.map(({ text }) => text.replaceAll("_", ""));
  const [name] = valuesAt(state, "bands", 0.5).find(([name]) =>
    name.startsWith("W_L"),
  )!;
  return {
    drawn: drawn.includes("WFn") ? "W_Fn" : "W_F",
    read: name.split(" − ")[1],
  };
}

describe("the read head measures from the Fermi level that the picture names", () => {
  it.each<[Simulation, Given, string]>([
    ["crystal", {}, "W_F"],
    ["crystal", { light: 0.5 }, "W_Fn"],
    // So little light parts them by less than one can see.
    ["crystal", { T: 600, light: 1e-4 }, "W_F"],
    ["crystal", { light: 0.5, hnu: 1 }, "W_F"],
    ["junction", { U: 0 }, "W_F"],
    ["junction", { U: 5e-4 }, "W_F"],
    ["junction", { U: 2e-3 }, "W_Fn"],
    ["junction", { U: 0, light: 0.5 }, "W_Fn"],
    ["bipolar", {}, "W_Fn"],
    ["bipolar", { UBE: 0, UCE: 0 }, "W_F"],
  ])("%s, %o: %s", (simulation, given, level) => {
    expect(levelsIn(simulation, given)).toEqual({ drawn: level, read: level });
  });
});
