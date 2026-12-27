import { describe, expect, test } from "vitest";

import { effectIn } from "~/lib/effect";
import { scaleOf } from "~/lib/scales";
import { EFFECTS, textOf } from "~/lib/texts/effects";

import { reference } from "../../../test/reference";
import { junction, type JunctionHint } from ".";
import type { JunctionCase } from "./state";
import { constantsOf, type Given, settingsOf, solved } from "./testing";

const slider = (given: Given) =>
  scaleOf("junction", "U", settingsOf(given), constantsOf(given));

const isAllowed = (given: Given) => {
  const { min, max } = slider(given);
  const state = solved(given);
  const { U } = state.settings;
  return U >= min && U <= max && junction.limits(state).length === 0;
};

test("every case and hint is reached by a setting that the controls allow", () => {
  const atBorders = reference<Given, unknown>("junction-cases").cases;
  const allowed = [{ ND: 3e17, U: -7 }, ...atBorders.map(({ given }) => given)]
    .filter(isAllowed)
    .map(solved);
  const cases: Record<JunctionCase, true> = {
    vanish: true,
    thermal: true,
    zener: true,
    avalanche: true,
    photodiode: true,
    solar: true,
    equilibrium: true,
    reverse: true,
    tunnel: true,
    schottky: true,
    strong: true,
    recombination: true,
    ideal: true,
  };
  const hints: Record<JunctionHint, true> = {
    reverseGen: true,
    reverseDiff: true,
    led: true,
    heat: true,
    asymmetric: true,
    capForward: true,
    capReverse: true,
    shortRegion: true,
    longRegion: true,
    temperature: true,
  };
  expect(new Set(allowed.map((state) => state.case))).toEqual(
    new Set(Object.keys(cases)),
  );
  expect(new Set(allowed.flatMap(junction.hintsOnCard))).toEqual(
    new Set(Object.keys(hints)),
  );
});

test("a lit tunnel diode in reverse shows the tunnelling while that carries the current", () => {
  const given = { NA: 1e19, ND: 1e19, U: -0.3, light: 0.001 } as const;
  const { jT, jph } = solved(given).values;
  expect(jT / jph).toBeGreaterThan(1e6);
  expect(solved({ ...given, light: 0 }).case).toBe("zener");
  expect(solved(given).case).toBe("zener");
});

describe("marks", () => {
  const BROKEN = ["zener", "avalanche", "thermal"];
  const marksOf = (given: Given) =>
    Object.fromEntries(
      junction.marks(solved(given)).map(({ name, value }) => [name, value]),
    );

  test.each<Given>([
    {},
    { material: "Ge" },
    { T: 450 },
    { Wn: 1e-5 },
    { NA: 1e19, ND: 1e19 },
    { ND: 1e17 },
    { material: "GaAs", ND: 5e17 },
    { light: 0.6 },
    { metal: true, ND: 1e17 },
    { material: "Ge", metal: true, ND: 5e16 },
    { material: "Ge", ND: 1e16, T: 450 },
    ...[300, 310].map((T) => ({
      material: "Ge" as const,
      metal: true,
      ND: 1e17,
      U: -9,
      T,
    })),
  ])("stand where their cases begin: %o", (given) => {
    const caseAt = (U: number) => solved({ ...given, U }).case;
    const isBelowLight = (U: number) => {
      const { j, jph } = solved({ ...given, U }).values;
      return j < Math.abs(jph);
    };
    const { max } = slider(given);
    const { breakdown, ...others } = marksOf(given);
    if (breakdown !== undefined) {
      expect(BROKEN).toContain(caseAt(breakdown * (1 + 2e-4)));
      expect(BROKEN).not.toContain(caseAt(0.99 * breakdown));
    }
    for (const [name, U] of Object.entries(others)) {
      expect(caseAt(U)).toBe(name);
      const before = U - max / 60;
      if (!isBelowLight(before)) expect(caseAt(before)).not.toBe(name);
    }
  });

  test.each([0, 0.01, 0.1])(
    "where the ideal slope begins the current grows about e times per U_T, with a light of %d",
    (light) => {
      const { ideal } = marksOf({ light });
      const [here, next] = [ideal, ideal + 1e-4].map((U) =>
        solved({ light, U }),
      );
      const { UT } = here.values;
      const slope = (UT * Math.log(next.values.j / here.values.j)) / 1e-4;
      expect(slope).toBeGreaterThan(0.5);
      expect(slope).toBeLessThan(2);
    },
  );

  test("some devices have no mark of a kind", () => {
    expect(marksOf({ T: 450 })).not.toHaveProperty("ideal");
    expect(marksOf({ NA: 1e19, ND: 1e19 })).not.toHaveProperty("breakdown");
    expect(marksOf({})).toHaveProperty("ideal");
    expect(marksOf({ ND: 1e17 })).toHaveProperty("breakdown");
    // Far from U_BR, but its own current heats it without an end.
    const hot = { material: "Ge", ND: 1e16, T: 450 } as const;
    expect(marksOf(hot).breakdown).toBeGreaterThan(-4);
  });

  test("the heat is that of the current that the bulk lets through", () => {
    const thin = { material: "Ge", NA: 1.4e14, ND: 9.45e14, Wp: 4.85e-4 };
    expect(marksOf({ ...thin, T: 374 } as Given).breakdown).toBeLessThan(-0.3);
  });

  test("the breakdown stands still while the voltage moves", () => {
    const given = { material: "Ge", metal: true, ND: 5e16 } as const;
    const found = [-9, -4, 0, 0.2].map(
      (U) => marksOf({ ...given, U }).breakdown,
    );
    expect(found[0]).toBeLessThan(0);
    for (const U of found) expect(U).toBeCloseTo(found[0], 9);
  });
});

describe("hints", () => {
  const every = [false, true].flatMap((metal) =>
    (["Si", "Ge", "GaAs", "GaN"] as const).flatMap((material) =>
      [1e14, 1e16, 1e18].flatMap((ND) =>
        [1e-5, 1e-3, 3e-2].flatMap((Wn) =>
          [-2, 0, 0.3, 0.6, 1].map((U) => ({ metal, material, ND, Wn, U })),
        ),
      ),
    ),
  );

  test("name only what is there", () => {
    for (const given of every) {
      const state = solved(given);
      const hints = junction.hints(state);
      if (given.metal) expect(hints).not.toContain("shortRegion");
      if (hints.includes("capForward"))
        expect(state.values.CD).toBeGreaterThan(state.values.Cs!);
    }
  });
});

describe("a region is called", () => {
  const every = [1e-4, 3e-2].flatMap((Wn) =>
    [0, 0.5].flatMap((light) =>
      [0.5, 0.9, 1].flatMap((lamp) =>
        [-2, 0.5].map((U) => solved({ Wn, light, lamp, U, tau0: 1e-6 })),
      ),
    ),
  );
  /** Holes beyond equilibrium in the n region at a share of its width, over the greatest of them */
  const excessAt = (state: (typeof every)[number], shares: number[]) => {
    const { from, to } = state.regions.at(-1)!;
    const shareOf = (i: number) => 1e-6 + (i / 100) * (1 - 1e-6);
    const at = (share: number) => from + share * (to - from);
    const { nn0, ni } = state.values;
    const beyond = (places: number[]) =>
      Array.from(state.profile(places).p, (p) => Math.abs(p - ni! ** 2 / nn0!));
    const all = beyond(Array.from({ length: 101 }, (_, i) => at(shareOf(i))));
    return beyond(shares.map(at)).map((one) => one / Math.max(...all));
  };

  test("short where the minorities lie on a straight line", () => {
    const short = every.filter((state) =>
      junction.hints(state).includes("shortRegion"),
    );
    expect(short.length).toBeGreaterThan(0);
    for (const state of short) {
      const [quarter, half] = excessAt(state, [0.25, 0.5]);
      expect(quarter).toBeCloseTo(0.75, 1);
      expect(half).toBeCloseTo(0.5, 1);
    }
  });

  test("long where they decay before the contact", () => {
    const long = every.filter((state) =>
      junction.hints(state).includes("longRegion"),
    );
    expect(long.length).toBeGreaterThan(0);
    for (const state of long)
      expect(Math.max(...excessAt(state, [0.8, 0.9, 0.97]))).toBeLessThan(0.1);
  });
});

test("asymmetric is a junction with its zone and its injection in the weaker doped side", () => {
  const sizes = [1e-5, 1e-4, 3e-2];
  const every = [1e14, 1e16, 1e17].flatMap((weak) =>
    sizes.flatMap((Wp) =>
      sizes.flatMap((Wn) =>
        [-5, 0.3].flatMap((U) => [
          { NA: 1e18, ND: weak, Wp, Wn, U },
          { NA: weak, ND: 1e18, Wp, Wn, U },
        ]),
      ),
    ),
  );
  const named = every
    .map(solved)
    .filter((state) => junction.hints(state).includes("asymmetric"));
  expect(named.length).toBeGreaterThan(every.length / 4);
  for (const { settings, values, jn } of named) {
    const { w, wp, wn, jpS } = values as Record<string, number>;
    const isP = settings.NA < settings.ND;
    expect((isP ? wp : wn) / w).toBeGreaterThan(0.9);
    const [into, other] = isP ? [jn, jpS] : [jpS, jn];
    expect(Math.abs(into)).toBeGreaterThan(Math.abs(other));
  }
});

test("beyond 5 V a breakdown is an avalanche, and its voltage grows with T (p. 146, 149)", () => {
  const at = (T: number) => solved({ NA: 1e19, ND: 2.8e17, U: -7, T });
  const [cold, warm] = [at(300), at(350)];
  expect(cold.values.UBR).toBeGreaterThan(5.1);
  expect(cold.values.UBR).toBeLessThan(6);
  expect(cold.case).toBe("avalanche");
  expect(warm.values.UBR).toBeGreaterThan(cold.values.UBR!);
  const { de } = textOf(EFFECTS.junction.avalanche, cold.settings);
  expect(de).toContain("5 V");
});

describe("heavily doped on both sides", () => {
  const every = (["Si", "Ge", "GaAs", "GaN"] as const).flatMap((material) =>
    [1e18, 2e18, 3e18, 3.9e18, 1e19].flatMap((N) =>
      [-1, -0.5, -0.1, 0.1, 0.2, 0.3].map((U) =>
        solved({ material, NA: N, ND: N, U }),
      ),
    ),
  );

  test("the current that falls as U rises is that of a tunnel diode", () => {
    const falling = every.filter(({ values }) => values.rd! < 0);
    expect(falling.length).toBeGreaterThan(10);
    for (const state of falling) expect(state.case).toBe("tunnel");
  });
});

describe("what carries the reverse current", () => {
  const every = (["Si", "Ge", "GaAs", "GaN"] as const).flatMap((material) =>
    [300, 400].flatMap((T) =>
      [1e18, 1e19].flatMap((NA) =>
        [1e14, 1e16, 1e18, 1e19].flatMap((ND) =>
          [0, 1e-4, 0.6].flatMap((light) =>
            [-5, -1, -0.1, 0].map((U) =>
              solved({ material, T, NA, ND, light, hnu: 3.5, U }),
            ),
          ),
        ),
      ),
    ),
  );

  test("generation or diffusion is named only where it exceeds all others", () => {
    const seen = new Set<string>();
    for (const state of every) {
      const { jRLZ, jpS, jT, jBR, jph } = state.values as Record<
        string,
        number
      >;
      const parts = { reverseGen: jRLZ, reverseDiff: state.jn + jpS };
      const sizes = [...Object.values(parts), jT, jBR, jph].map(Math.abs);
      const all = sizes.reduce((sum, size) => sum + size);
      const hints = junction.hints(state);
      for (const [hint, part] of Object.entries(parts)) {
        if (!hints.includes(hint as JunctionHint)) continue;
        seen.add(hint);
        expect(Math.abs(part), hint).toBeGreaterThan(all / 2);
      }
    }
    expect(seen).toEqual(new Set(["reverseGen", "reverseDiff"]));
  });
});

describe("light from the junction", () => {
  const colourOf = (given: Given) => solved(given).colour;

  test("has the name of its wavelength", () => {
    expect(colourOf({ material: "GaAs", U: 1.2 })).toBe("infrared");
    expect(colourOf({ material: "GaN", U: 3 })).toBe("ultraviolet");
  });

  test.each<Given>([
    { material: "GaAs", U: 0 },
    { material: "Si", U: 0.8 },
    { material: "Ge", U: 0.4 },
    { material: "GaAs", U: 0.6, metal: true },
  ])("none: %o", (given) => expect(colourOf(given)).toBeNull());
});

test("the card does not say that no current flows while amperes do", () => {
  const state = solved({ NA: 1e19, ND: 1e19, U: 0.05 });
  expect(state.values.j).toBeGreaterThan(1);
  const { en } = textOf(EFFECTS.junction[state.case], state.settings);
  expect(en).not.toContain("no current flows");
});

test("the card does not say that a diode no longer rectifies while it does", () => {
  const doped = { material: "Ge", NA: 1e18, ND: 1e14, T: 330 } as const;
  const [forward, reverse] = [0.3, -0.3].map((U) => solved({ ...doped, U }));
  expect(forward.values.j! / -reverse.values.j!).toBeGreaterThan(100);
  const { en } = textOf(EFFECTS.junction[forward.case], forward.settings);
  expect(en).not.toContain("no longer rectifies");
});

test("the card names the ideal slope only where the current has it", () => {
  const state = solved({ NA: 1e18, ND: 1e17, Wn: 1e-4, U: 0.8 });
  const { gd, j, UT } = state.values;
  expect((gd! * UT!) / j!).toBeLessThan(0.3);
  expect(state.case).toBe("ideal");
  const { en } = textOf(EFFECTS.junction[effectIn(state)], state.settings);
  expect(en).not.toContain("the ideal slope");
  expect(en).toContain("series resistance");
  expect(effectIn(solved({ U: 0.35 }))).toBe("ideal");
});

test("the card promises the slope of the recombination only where the current has it", () => {
  const thin = { NA: 1e14, ND: 1e14, tau0: 1e-9 };
  const all = [0.2, 0.4, 0.6].flatMap((U) =>
    (["Si", "GaAs"] as const).map((material) =>
      solved({ ...thin, U: U * (material === "Si" ? 1 : 1.8), material }),
    ),
  );
  const flat = all.filter(
    ({ case: shown, values: { gd, j, UT } }) =>
      shown === "recombination" && (gd! * UT!) / j! < 0.2,
  );
  expect(flat).not.toEqual([]);
  for (const state of flat)
    expect(effectIn(state)).toBe("recombinationWithBulk");
});

test("a cold silicon diode is not said to have a large n_i or a high temperature", () => {
  const cold = { T: 250, NA: 1.8e16, ND: 1.7e14, Wn: 1.2e-5, tau0: 5.6e-5 };
  const state = solved({ ...cold, U: -1 });
  const texts = junction
    .hintsOnCard(state)
    .map((hint) => textOf(EFFECTS.junction[hint], state.settings).en);
  expect(texts.join("\n")).not.toContain("With a large n_i (Ge, high T)");
});

test("capForward only where C_D still grows about exponentially with the voltage", () => {
  const steepnessAt = (U: number) => {
    const [state, next] = [solved({ U }), solved({ U: U + 0.001 })];
    const { CD, UT } = state.values as Record<string, number>;
    return (UT * Math.log(next.values.CD! / CD)) / 0.001;
  };
  expect(junction.hints(solved({ U: 0.5 }))).toContain("capForward");
  expect(steepnessAt(0.5)).toBeGreaterThan(0.5);
  expect(steepnessAt(0.9)).toBeLessThan(0.25);
  expect(junction.hints(solved({ U: 0.9 }))).not.toContain("capForward");
});

test("a lit diode is not said to be without light, also where hardly any voltage lets current flow forward", () => {
  const state = solved({ material: "Ge", light: 0.1, U: 0.06 });
  expect(state.values.jph).toBeLessThan(0);
  expect(state.values.j).toBeGreaterThan(1e-3);
  const { en } = textOf(EFFECTS.junction[effectIn(state)], state.settings);
  expect(en).not.toContain("Without voltage and light");
});
