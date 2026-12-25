import { describe, expect, test } from "vitest";

import type { SettingsOf } from "~/lib/settings";

import { changed, type Given, solved } from "./testing";

type Change = Partial<SettingsOf["junction"]>;

/** How far the current goes beyond both steady states, in units of their distance */
function beyondBoth(before: Given, change: Change): number {
  const process = changed(solved(before), change);
  const [from, to] = [0, Infinity].map((t) => process.at(t).values.j!);
  const all = Array.from(process.current!.y).concat(from);
  const above = Math.max(...all) - Math.max(from, to);
  const below = Math.min(from, to) - Math.min(...all);
  return Math.max(above, below) / Math.abs(to - from);
}

/** What is stored flows back while the junction cools or the light goes out. */
const FLOWS_BACK = 0.3;

describe("several changes at once bring no current that neither state has", () => {
  test.each<[string, Given, Change]>([
    ["warmer, light on", { U: 0.4 }, { T: 400, light: 0.3 }],
    ["warmer, light off", { U: 0.4, light: 0.3 }, { T: 400, light: 0 }],
    ["colder, light on", { U: 0.4, T: 400 }, { T: 300, light: 0.3 }],
    ["colder, light off", { U: 0.4, T: 400, light: 0.3 }, { T: 300, light: 0 }],
    ["warmer, 10 mV more", { U: 0.4 }, { T: 400, U: 0.41 }],
    ["colder, further in reverse", { U: -5, T: 450 }, { T: 300, U: -6 }],
    [
      "GaAs warmer, light on",
      { material: "GaAs", ND: 1e16, U: 1 },
      { T: 400, light: 0.3 },
    ],
    [
      "Ge in reverse warmer, light off",
      { material: "Ge", U: -4.1, light: 1 },
      { T: 320, light: 0 },
    ],
    // Its own current heats it by 5 K and more.
    [
      "Ge heating itself, colder, further in reverse",
      { material: "Ge", T: 420, U: -1 },
      { T: 380, U: -8 },
    ],
    [
      "Ge heating itself close to its limit, colder, further in reverse",
      { material: "Ge", ND: 1e14, T: 440, U: -1 },
      { T: 395, U: -4.9 },
    ],
    [
      "shorter lifetime, light on, forward",
      { U: 0.4 },
      { tau0: 1e-8, light: 0.3 },
    ],
    ["shorter lifetime, forward", { U: 0.6 }, { tau0: 1e-7 }],
    ["shorter lifetime, in light", { U: -5, light: 0.5 }, { tau0: 1e-6 }],
    [
      "longer lifetime, light on, in reverse",
      { U: -5, tau0: 1e-6 },
      { tau0: 1e-5, light: 0.5 },
    ],
  ])("%s", (_, before, change) => {
    expect(beyondBoth(before, change)).toBeLessThan(FLOWS_BACK);
  });

  test.each<[string, Given, Change]>([
    ["with the default widths", { U: -5 }, { tau0: 1e-6, light: 0.5 }],
    [
      "with the light far from the zone",
      { U: -10.8, Wn: 6.2e-4 },
      { tau0: 1.1e-6, light: 0.59 },
    ],
    [
      "the lamp moves instead",
      { U: -5, light: 0.5, lamp: 0.95 },
      { tau0: 1e-6, lamp: 0.5 },
    ],
    [
      "colder, too",
      { U: -10.8, Wn: 6.2e-4 },
      { T: 290, tau0: 1.1e-6, light: 0.59 },
    ],
  ])("shorter lifetime, light on, in reverse: %s", (_, before, change) => {
    expect(beyondBoth(before, change)).toBeLessThan(FLOWS_BACK);
  });

  test("a hot junction with the lifetime of the cold one does carry more, but not twice as much", () => {
    const hot = { U: 0.49, T: 400, tau0: 1e-4, NA: 1e15, ND: 1e16 };
    const beyond = beyondBoth(hot, { T: 250, tau0: 1e-6, light: 0.3 });
    expect(beyond).toBeGreaterThan(0);
    expect(beyond).toBeLessThan(1);
  });
});
