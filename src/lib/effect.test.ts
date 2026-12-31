import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { DEVICES } from "~/lib/devices";
import type { Both } from "~/lib/language";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";
import { EFFECTS, textOf } from "~/lib/texts/effects";
import { begun, type Run } from "~/lib/time";

import { effectIn, effectOf } from "./effect";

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

  it.each<[Given, Given]>([
    [{ light: 1 }, { U: -0.1 }],
    [{ U: -1e-3, light: 1 }, { light: 0.9 }],
  ])("is no stored charge where light alone lifts U_j: %o → %o", (from, to) => {
    const run = changed(at(from), to);
    expect(effectOf(run)).toBe(run.change.end.case);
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

  it("does not say that I_D hardly depends on U_DS where λ is large (p. 269, 279)", () => {
    for (const type of ["nfet", "pfet"] as const) {
      const settings = { ...INITIAL.mosfet, type, L: 1e-5, UGS: 1, UDS: 1 };
      const state = DEVICES.mosfet.solve(settings, DEFAULTS);
      expect(DEVICES.mosfet.hintsOnCard(state)).toContain("shortChannel");
      const { de, en }: Both = textOf(
        EFFECTS.mosfet[effectIn(state)],
        settings,
      );
      expect(de).not.toContain("kaum noch");
      expect(en).not.toContain("hardly depends");
    }
    for (const UDS of [1, 3, 5]) {
      const settings = { ...INITIAL.mosfet, L: 1e-4, UGS: 1, UDS };
      const long = DEVICES.mosfet.solve(settings, DEFAULTS);
      expect(effectIn(long)).toBe("saturation");
    }
  });
});

it("names the page of λ where it says that I_D goes on rising in saturation (p. 279)", () => {
  expect(EFFECTS.mosfet.saturationShort.text.en).toContain("λ");
  expect(EFFECTS.mosfet.saturationShort.pages).toContain("279");
});

it("does not say that I_D hardly depends on U_DS where it rises by half, also without DIBL", () => {
  const at = (UDS: number) => {
    const own = { NA: 1e17, NK: 0, dox: 2.6e-7, L: 4e-5, UGS: 1, UDS };
    return DEVICES.mosfet.solve({ ...INITIAL.mosfet, ...own }, DEFAULTS);
  };
  expect(at(5).values.ID / at(1).values.ID).toBeGreaterThan(1.4);
  const state = at(3);
  const { de, en } = textOf(EFFECTS.mosfet[effectIn(state)], state.settings);
  expect(de).not.toContain("kaum noch");
  expect(en).not.toContain("hardly depends");
});
