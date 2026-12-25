import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";
import { EFFECTS } from "~/lib/texts/effects";
import { begun, momentOf, type Run } from "~/lib/time";

import { effectOf } from "./effect";

type Given = Partial<SettingsOf["junction"]>;

const HOW = { simulation: "junction", lessMotion: false } as const;
const at = (given: Given) =>
  begun(undefined, { ...INITIAL.junction, ...given }, DEFAULTS, HOW);
const changed = (run: Run, given: Given) =>
  begun(
    run,
    { ...(run.change.end.settings as SettingsOf["junction"]), ...given },
    DEFAULTS,
    HOW,
  );
const after = (run: Run, taus: number): Run => ({
  ...run,
  t: taus * run.change.tau,
});

describe("the effect", () => {
  it("is the stored charge from the switching into reverse to the end of the process", () => {
    const run = changed(at({ U: 0.6 }), { U: -5 });
    expect(EFFECTS.junction).toHaveProperty("storage");
    for (const taus of [0, 1e-3, 1, 5])
      expect(effectOf(after(run, taus))).toBe("storage");
    expect(effectOf({ ...run, t: run.change.duration })).toBe("reverse");
    expect(effectOf({ ...run, t: Infinity })).toBe("reverse");
  });

  it.each<[string, Given, Given, number, Given?]>([
    ["switched into reverse", { U: 0.6 }, { U: -5 }, 0],
    ["again, while charge is stored", { U: 0.6 }, { U: -5 }, 0.05, { U: -6 }],
    ["back, while charge is stored", { U: 0.6 }, { U: -5 }, 0.05, { U: 0.4 }],
    ["further, once it is gone", { U: 0.6 }, { U: -5 }, 5, { U: -6 }],
    ["more reverse voltage", { U: -1 }, { U: -5 }, 0],
    ["from none", { U: 0 }, { U: -5 }, 0],
    ["less forward voltage", { U: 0.6 }, { U: 0.3 }, 0],
    ["cooler in reverse", { U: -5 }, { T: 250 }, 0],
    ["with a metal", { U: 0.2, metal: true }, { U: -5 }, 0],
  ])("says the same as the states of the process: %s", (_, ...way) => {
    const [from, to, taus, next] = way;
    let run = changed(at(from), to);
    if (next) run = changed(after(run, taus), next);
    const soon = momentOf(after(run, 1e-3));
    expect(effectOf(run) === "storage").toBe(
      "isStoring" in soon && soon.isStoring,
    );
  });

  it("is the case of the settings in the other simulations", () => {
    for (const simulation of ["crystal", "bipolar", "mosfet"] as const) {
      const run = begun(undefined, INITIAL[simulation], DEFAULTS, {
        simulation,
        lessMotion: false,
      });
      expect(effectOf(run)).toBe(run.change.end.case);
    }
  });
});
