import { describe, expect, it } from "vitest";

import { DEFAULTS } from "./constants";
import { DEVICES } from "./devices";
import { GUIDE } from "./guide";
import { isLensOf } from "./lenses";
import { settingsWith, SIMULATIONS } from "./parameters";
import effects from "./texts/effects.json";

/** They show a process or a chart, no case of the device. */
const OTHERWISE = [
  "lightOff",
  "highFrequency",
  "storage",
  "measureUD",
  "fastSlow",
  "surfaceStates",
  "gateCaps",
  "vsBipolar",
];

describe.each(SIMULATIONS)("the guide: %s", (simulation) => {
  const steps = GUIDE[simulation];
  const device = DEVICES[simulation];

  it("names each effect with a number once, in their order", () => {
    const numbers = Object.values(effects[simulation]).flatMap((effect) =>
      "id" in effect ? [String(effect.id)] : [],
    );
    const order = (id: string) => id.slice(1).split(".").map(Number);
    const sorted = [...new Set(numbers)].toSorted((one, other) => {
      const [[a, b], [c, d]] = [order(one), order(other)];
      return a - c || b - d;
    });
    const named = steps
      .map(({ effect }) => effect)
      .filter((effect) => effect !== undefined);
    expect(named).toEqual(sorted);
  });

  it.each(steps)("$key", ({ key, title, text, set, lens, chart, effect }) => {
    expect(title.de && title.en && text.de && text.en).toBeTruthy();
    if (lens) expect(isLensOf(simulation, lens)).toBe(true);
    if (chart) expect(Object.keys(device.charts)).toContain(chart);
    if (!effect || OTHERWISE.includes(key)) return;
    const settings = settingsWith(simulation, set);
    const state = device.solve(settings as never, DEFAULTS);
    expect([state.case, ...device.hintsOnCard(state as never)]).toContain(key);
  });
});

it("sends the eye to the device while the two crystals meet there, not to a lens in which nothing happens", () => {
  const step = GUIDE.junction.find(({ key }) => key === "thoughtExperiment")!;
  expect(step.chart ?? step.lens).toBeUndefined();
});

it("shows a donor and an acceptor where it explains both", () => {
  const step = GUIDE.crystal.find(({ key }) => key === "dopants")!;
  expect(settingsWith("crystal", step.set)).toMatchObject({
    ND: expect.toSatisfy((ND: number) => ND > 0),
    NA: expect.toSatisfy((NA: number) => NA > 0),
  });
});

it.fails(
  "shows a straight line where it speaks of one, not in the lens with powers of ten",
  () => {
    const bent = Object.values(GUIDE)
      .flat()
      .filter(({ text }) => text.en.includes("straight line"))
      .filter(({ lens }) => lens === "densities");
    expect(bent.map(({ key }) => key)).toEqual([]);
  },
);
