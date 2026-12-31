import { describe, expect, test } from "vitest";

import { effectIn } from "~/lib/effect";
import { materialAt, velocity } from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";
import { EFFECTS, textOf } from "~/lib/texts/effects";
import { reference } from "../../../test/reference";

import { hints, hintsOnCard, limits, marks } from "./hints";
import type { CrystalCase } from "./state";
import { type Given, solved } from "./testing";

describe.each(["crystal-equilibrium", "crystal-field-light", "crystal-cases"])(
  "%s: case and hints",
  (file) => {
    test.each(reference<Given, { case: string; hints: string[] }>(file).cases)(
      "$name",
      ({ given, expected }) => {
        const state = solved(given);
        expect({ case: state.case, hints: hints(state) }).toEqual({
          case: expected.case,
          hints: expected.hints,
        });
      },
    );
  },
);

describe("the list of effects", () => {
  test.each(
    reference<Given, { case: string; shown: string[] }>("crystal-effects")
      .cases,
  )("$name", ({ name, given, expected }) => {
    const state = solved(given);
    const shown = hintsOnCard(state);
    expect(state.case).toBe(expected.case);
    expect(shown).toEqual(expected.shown);
    const [, effect] = name.split(" ");
    if (effect !== "lightOff") expect([state.case, ...shown]).toContain(effect);
    expect(limits(state)).toEqual([]);
  });
});

test("a sample is short where the excess falls straight to the farther contact, long where it decays before", () => {
  const seen = new Set<string>();
  for (const length of [10e-4, 60e-4, 0.03])
    for (const lamp of [0, 0.03, 0.3, 0.5, 0.97, 1]) {
      const state = solved({ length, lamp, light: 0.3, tau0: 1e-6 });
      const { from, to } = state.light!;
      const [edge, contact] = lamp <= 0.5 ? [to, length] : [from, 0];
      const left = (share: number) =>
        state.excess(edge + share * (contact - edge)) / state.excess(edge);
      const named = hints(state).filter((hint) => hint.endsWith("Sample"));
      for (const hint of named) seen.add(`${hint} ${lamp}`);
      if (named.includes("shortSample")) expect(left(0.5)).toBeCloseTo(0.5, 1);
      if (named.includes("longSample")) expect(left(0.8)).toBeLessThan(0.15);
    }
  for (const lamp of [0, 0.5, 1])
    for (const hint of ["shortSample", "longSample"])
      expect(seen).toContain(`${hint} ${lamp}`);
});

describe("the maps", () => {
  const LETTERS: Record<string, CrystalCase> = {
    e: "exhaustion",
    f: "freezeout",
    i: "intrinsic",
    c: "compensation",
    o: "insulator",
    r: "ohm",
    s: "saturation",
    w: "photonWeak",
    l: "weakInjection",
    h: "strongInjection",
    b: "fieldLight",
  };
  type Axis = Partial<Record<keyof SettingsOf["crystal"], number[]>>;
  const { cases } = reference<Given, { rows: string[] }, { x: Axis; y: Axis }>(
    "crystal-maps",
  );
  test.each(cases)("$name", ({ given, x, y, expected }) => {
    const [[across, columns]] = Object.entries(x);
    const [[up, lines]] = Object.entries(y);
    const rows = lines.map((value, row) =>
      columns.map((other, column) =>
        expected.rows[row][column] === "."
          ? undefined
          : solved({ ...given, [across]: other, [up]: value }).case,
      ),
    );
    expect(rows).toEqual(
      expected.rows.map((row) => Array.from(row, (letter) => LETTERS[letter])),
    );
  });
});

describe("marks on the thermometer", () => {
  const placesOf = (given: Given) =>
    Object.fromEntries(
      marks(solved(given)).map(({ name, value }) => [name, value]),
    );

  test.each(
    reference<
      Given,
      { freezeEnd: number | null; intrinsicStart: number | null }
    >("crystal-marks").cases,
  )("$name", ({ given, expected }) => {
    const { freezeEnd = null, intrinsicStart = null } = placesOf(given);
    expect({ freezeEnd, intrinsicStart }).toEqual(expected);
  });

  test("the end of freeze-out stands on the border", () => {
    const { freezeEnd } = placesOf({});
    expect(solved({ T: freezeEnd - 5 }).case).toBe("freezeout");
    expect(solved({ T: freezeEnd }).case).toBe("exhaustion");
  });

  test.each([1e16, 0.999e16])(
    "beside N_D = 10¹⁶, N_A = %d has no end of freeze-out",
    (NA) => {
      expect(placesOf({ NA })).not.toHaveProperty("freezeEnd");
      expect(solved({ NA, T: 50 }).case).toBe("compensation");
    },
  );

  test("neither voltage nor light moves them", () => {
    expect(placesOf({ U: -12, light: 0.8 })).toEqual(placesOf({}));
  });
});

describe("where the controls stop", () => {
  test("above j_max, with light, too", () => {
    const strong = { ND: 1e18, length: 1e-4 };
    expect(limits(solved({ ...strong, U: 0.0204 }))).toEqual([]);
    expect(limits(solved({ ...strong, U: 0.0205 }))).toEqual(["current"]);
    const lit: Given = {
      material: "GaAs",
      ND: 0,
      length: 0.1,
      tau0: 1e-4,
      U: 20,
      hnu: 1.6,
    };
    expect(limits(solved({ ...lit, light: 0.451 }))).toEqual([]);
    expect(limits(solved({ ...lit, light: 0.452 }))).toEqual(["current"]);
  });

  test("a result that is no number goes before all else", () => {
    const state = solved({ ND: 1e18, length: 1e-4, U: 20 });
    expect(
      limits({ ...state, values: { ...state.values, sigma: NaN } }),
    ).toEqual(["solver"]);
  });
});

test("the card shows what is special first", () => {
  expect(hintsOnCard(solved({ ND: 1e19, T: 100 }))).toEqual([
    "scattering",
    "fermiEdge",
  ]);
  expect(hintsOnCard(solved())).toEqual(["minorities", "ptc"]);
  expect(hintsOnCard(solved({ material: "SiO2", U: 5 }))).toEqual([]);
});

test("the card does not say that a field drags an excess that stays where it is", () => {
  const state = solved({ ND: 0, NA: 0, U: 2, light: 0.5 });
  const { length } = state.settings;
  const [left, right] = [0.3, 0.7].map((x) => state.excess(x * length));
  expect(left / right).toBeCloseTo(1, 3);
  const { en } = textOf(EFFECTS.crystal[effectIn(state)], state.settings);
  expect(en).not.toContain("Drift stretches the excess");

  const doped = solved({ U: 2, light: 0.01 });
  expect(
    doped.excess(0.7 * length) / doped.excess(0.3 * length),
  ).not.toBeCloseTo(1, 1);
  expect(effectIn(doped)).toBe("fieldLight");
});

test("the card does not call a partly compensated crystal almost as empty as an undoped one", () => {
  const state = solved({ ND: 1e16, NA: 9.2e15 });
  const { n, ni } = state.values;
  expect(n! / ni!).toBeGreaterThan(1e4);
  const { en } = textOf(EFFECTS.crystal[state.case], state.settings);
  expect(en).not.toContain("almost as few free carriers");
});

test("the card does not speak of the plateau while donors are frozen out", () => {
  const state = solved({ ND: 1e17, T: 150 });
  expect(state.case).toBe("freezeout");
  const texts = hintsOnCard(state).map(
    (hint) => textOf(EFFECTS.crystal[hint], state.settings).en,
  );
  expect(texts.join("\n")).not.toContain("In the plateau n stays constant");
});

test("the card does not say that the current falls behind while it is ohmic", () => {
  const holes = { material: "GaAs", ND: 0, NA: 1e16, length: 0.003 } as const;
  const [state, weak] = [2.7, 0.01].map((U) => solved({ ...holes, U }));
  const ohmic = (weak.values.j! / 0.01) * 2.7;
  expect(state.values.j! / ohmic).toBeGreaterThan(0.95);
  const { en } = textOf(EFFECTS.crystal[state.case], state.settings);
  expect(en).not.toContain("falls behind the ohmic line");
});

test("only of electrons in GaAs does the card say that they are fastest in a certain field (p. 72)", () => {
  const strong = { U: 20, length: 1e-3 };
  const shown = (given: Given) => effectIn(solved({ ...strong, ...given }));
  expect(shown({ material: "GaAs", ND: 1e14 })).toBe("saturationGaAs");
  expect(shown({ material: "Si", ND: 1e14 })).toBe("saturation");
  const holes = { material: "GaAs", ND: 0, NA: 1e14, U: 100 } as const;
  expect(shown(holes)).toBe("saturation");
  // Up to the maximum the current grows, beyond it falls.
  const j = (U: number) =>
    solved({ material: "GaAs", ND: 1e14, length: 0.01, U }).values.j!;
  expect(j(30)).toBeGreaterThan(j(15));
  expect(j(100)).toBeLessThan(j(30));
});

test("the card does not say that the excess hardly drifts while the field has dragged it to one end", () => {
  const state = solved({ ND: 1e15, light: 1, U: 5 });
  const { length } = state.settings;
  expect(
    state.excess(0.9 * length) / state.excess(0.1 * length),
  ).toBeGreaterThan(10);
  const { en } = textOf(EFFECTS.crystal[effectIn(state)], state.settings);
  expect(en).not.toContain("hardly drifts");
});

test("the card tells whether the field moves the excess, whatever the doping, the bar and the lifetime", () => {
  const said = { fieldLight: 0, fieldLightHeld: 0 };
  for (const ND of [0, 1e13, 1e14, 1e15, 1e16])
    for (const U of [0.05, 0.5, 5])
      for (const light of [0.01, 1])
        for (const length of [0.003, 0.03, 0.1])
          for (const tau0 of [1e-7, 1e-5]) {
            const state = solved({ ND, U, light, length, tau0 });
            const effect = effectIn(state);
            if (!(effect in said)) continue;
            said[effect as keyof typeof said]++;
            // Beside the lamp, as far as diffusion carries the excess
            const far = Math.min(state.L, length / 4);
            const [left, right] = [-1, 1].map((side) =>
              state.excess(length / 2 + side * (length / 20 + far)),
            );
            const bent = Math.abs(Math.log(left / right));
            if (effect === "fieldLightHeld") expect(bent).toBeLessThan(0.7);
            else expect(bent).toBeGreaterThan(0.05);
          }
  expect(said.fieldLight).toBeGreaterThan(20);
  expect(said.fieldLightHeld).toBeGreaterThan(20);
});

test.fails(
  "the card does not say that there are as many electrons as holes in a doped crystal with little light",
  () => {
    const state = solved({ ND: 1e16, light: 0.05, tau0: 1e-8, U: 0.5 });
    const { settings, values } = state;
    const excess = state.excess(settings.lamp * settings.length);
    expect(values.n! / (values.p! + excess)).toBeGreaterThan(1000);
    const { de, en } = textOf(EFFECTS.crystal[effectIn(state)], settings);
    expect(de).not.toContain("fast gleich viele Elektronen und Löcher");
    expect(en).not.toContain("almost as many electrons as holes");
  },
);

test.fails(
  "the card names a field in which electrons in GaAs are fastest only where they are, or says when it holds",
  () => {
    const wrong = [100, 300, 600].filter((T) => {
      const given = { material: "GaAs", ND: 1e14, T, U: 20 } as const;
      const state = solved({ ...given, length: 1e-3 });
      const { settings, constants, values } = state;
      const { en } = textOf(EFFECTS.crystal[effectIn(state)], settings);
      const [, named] = /([\d.]+) kV\/cm/.exec(en) ?? [];
      if (!named || /\d K\b|dop/.test(en)) return false;
      const { electrons } = materialAt("GaAs", T, constants);
      const speedAt = (E: number) =>
        Math.abs(velocity(electrons, values.mun!, E));
      const E = 1000 * Number(named);
      return speedAt(E) < 0.9 * Math.max(speedAt(E / 2), speedAt(2 * E));
    });
    expect(wrong).toEqual([]);
  },
);
