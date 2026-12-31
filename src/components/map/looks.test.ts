import { expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { axisOf, PAIRS } from "~/lib/map/axes";
import { caseIn, COLUMNS, jobOf, NOT_SIMULATED, ROWS } from "~/lib/map/cells";
import { INITIAL, type Settings, settingsWith } from "~/lib/parameters";
import { chance } from "~/lib/particles/random";
import { PRESETS } from "~/lib/presets";
import type { Simulation } from "~/lib/settings";

import { reference } from "../../../test/reference";
import { type Look, lookOf } from "./looks";

/** All that its maps can set, somewhere on their axes */
function drawn(simulation: Simulation, i: number): Settings {
  let settings: Settings = INITIAL[simulation];
  PAIRS[simulation].flat().forEach((name, k) => {
    if (name === "UBC") return;
    const axis = axisOf(simulation, name, name, settings, DEFAULTS);
    settings = axis.set(settings, axis.scale.valueAt(chance(i, k, 0)));
  });
  return settings;
}

/** Two cases side by side in some of the rows and columns of the maps of these settings */
function meetingsIn(simulation: Simulation, all: readonly Settings[]) {
  const found = new Set<string>();
  const note = (cases: readonly string[]) => {
    for (const [i, one] of cases.slice(1).entries())
      if (one !== cases[i]) found.add([cases[i], one].sort().join(" "));
  };
  const range = (length: number) => Array.from({ length }, (_, i) => i);
  for (const settings of all)
    for (const pair of PAIRS[simulation]) {
      const caseAt = caseIn(jobOf(simulation, pair, settings, DEFAULTS));
      for (let row = 0; row < ROWS; row += 4)
        note(range(COLUMNS).map((column) => caseAt(column, row)));
      for (let column = 0; column < COLUMNS; column += 6)
        note(range(ROWS).map((row) => caseAt(column, row)));
    }
  return [...found]
    .map((names) => names.split(" ") as [string, string])
    .filter((names) => !names.includes(NOT_SIMULATED));
}

/** What someone who cannot tell red from green takes for the same */
const TWINS: Readonly<Record<string, string>> = {
  "kind-s-border": "kind-ue-border",
  "kind-pr-border": "kind-wf-border",
  "kind-tu-border": "ring",
};
const seenBy = ({ token, opacity, isStriped }: Look) =>
  `${TWINS[token] ?? token} ${opacity >= 0.4 ? "strong" : "weak"} ${isStriped}`;

it.each(["crystal", "junction", "bipolar", "mosfet"] as const)(
  "%s: cases that meet in a map look different, for the red-green blind, too",
  { timeout: 30_000 },
  (simulation) => {
    const meetings = meetingsIn(simulation, [
      INITIAL[simulation],
      ...Object.values(PRESETS[simulation]).map(({ set }) =>
        settingsWith(simulation, set),
      ),
      ...Array.from({ length: 6 }, (_, i) => drawn(simulation, i)),
    ]);
    expect(meetings.length).toBeGreaterThan(5);
    for (const [one, other] of meetings)
      expect(
        seenBy(lookOf(simulation, one)!),
        `${one} beside ${other}`,
      ).not.toBe(seenBy(lookOf(simulation, other)!));
  },
);

it("cases that meet rarely look different", () => {
  const { cases } = reference<
    object,
    { neighbours?: [string, string] },
    { sim: Simulation }
  >("pictures-map-cells");
  const rare = cases.filter(({ expected }) => expected.neighbours);
  expect(rare.length).toBeGreaterThan(10);
  for (const { name, sim, expected } of rare) {
    const [one, other] = expected.neighbours!.map((name) => lookOf(sim, name));
    expect(one, name).not.toEqual(other);
  }
});

it.fails(
  "cases that meet with light on a compensated crystal or a metal contact look different, for the red-green blind, too",
  { timeout: 30_000 },
  () => {
    const lit = [
      ["crystal", { NA: 1e16, light: 0.5 }],
      ["junction", { metal: true, light: 0.5 }],
    ] as const;
    const same = lit.flatMap(([simulation, set]) =>
      meetingsIn(simulation, [settingsWith(simulation, set)]).filter(
        ([one, other]) =>
          seenBy(lookOf(simulation, one)!) ===
          seenBy(lookOf(simulation, other)!),
      ),
    );
    expect(same).toEqual([]);
  },
);
