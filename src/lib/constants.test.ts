import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import { warningsOf } from "./assumptions";
import {
  changedOnly,
  type Constant,
  type Constants,
  CONSTANT_GROUPS,
  CONSTANT_KINDS,
  CONSTANTS,
  type ConstantWarning,
  constantsWith,
  DEFAULTS,
  readConstant,
  shownConstant,
  warningOf,
} from "./constants";
import { solved } from "./devices";
import { limitOf } from "./limits";
import { toTypeOver } from "./numbers";
import {
  entryOf,
  INITIAL,
  parametersOf,
  type Patch,
  type Settings,
  settingsWith,
  SIMULATIONS,
} from "./parameters";
import { scaleOf } from "./scales";
import type { Simulation } from "./settings";

type Typed = { given: { key: Constant; text: string } };
type FromElsewhere = { constants: Record<string, number> };
type Expected = {
  error?: string;
  value?: number;
  shown?: string;
  changed?: boolean;
  warning?: ConstantWarning | null;
  kept?: Record<string, number>;
  warnings?: Record<string, ConstantWarning>;
};

const { cases } = reference<unknown, Expected>("values-constants") as {
  cases: ((Typed | FromElsewhere) & {
    name: string;
    expected: Expected;
    tolerance?: number;
  })[];
};
const typedCases = cases.filter((one) => !("constants" in one)) as (Typed & {
  expected: Expected;
  tolerance: number;
})[];
const otherCases = cases.filter(
  (one) => "constants" in one,
) as (FromElsewhere & {
  expected: Expected;
})[];

const ENTRIES = Object.entries(CONSTANTS) as [
  Constant,
  (typeof CONSTANTS)[Constant],
][];

const warningAt = (key: Constant, value: number) =>
  warningOf(key, constantsWith({ [key]: value }));

const twelveDigits = (value: number) =>
  value.toExponential(11).replace(".", ",");

describe("a constant that is typed", () => {
  it.each(typedCases)(
    "$given.key: $given.text",
    ({ given: { key, text }, expected, tolerance }) => {
      const read = readConstant(key, text);
      if ("error" in read) return expect(read).toEqual(expected);
      const { value } = read;
      const changed = changedOnly({ [key]: value });
      expectClose(
        {
          value,
          shown: shownConstant(key, value),
          changed: key in changed,
          warning: warningOf(key, constantsWith(changed)) ?? null,
        },
        expected,
        tolerance,
      );
    },
  );
});

describe("constants from a link or the storage", () => {
  it.each(otherCases)("$name", ({ constants, expected }) => {
    const kept = changedOnly(constants);
    expect(kept).toEqual(expected.kept);
    const all = constantsWith(kept);
    const warnings = (Object.keys(kept) as Constant[]).flatMap((key) => {
      const warning = warningOf(key, all);
      return warning ? [[key, warning]] : [];
    });
    expect(Object.fromEntries(warnings)).toEqual(expected.warnings);
  });

  it("anything else is no change", () => {
    for (const anything of [null, undefined, 3, "q", [], { q: "1e-19" }])
      expect(changedOnly(anything)).toEqual({});
    expect(changedOnly({ q: NaN, k: Infinity, constructor: 1 })).toEqual({});
  });
});

describe("the register", () => {
  it("has 182 constants, each with unit, source, symbol and both names", () => {
    expect(ENTRIES).toHaveLength(182);
    for (const [key, entry] of ENTRIES) {
      for (const text of [entry.source, entry.tex, entry.de, entry.en])
        expect(text, key).toMatch(/\S/);
      expect(entry.unit, key).toBeTypeOf("string");
      expect(CONSTANT_GROUPS, key).toHaveProperty(entry.group);
      expect(CONSTANT_KINDS, key).toHaveProperty(entry.kind);
    }
  });

  it("the band gap of GaN names the page that has its 3.44 eV (p. 57)", () => {
    const { value, source } = CONSTANTS.Wg_GaN;
    expect(value).toBe(3.44);
    expect(source).toBe("p. 57");
  });

  it("each default lies in its limits and its trust range", () => {
    for (const [key, { value, min, max, trust }] of ENTRIES) {
      expect(min, key).toBeLessThanOrEqual(trust[0]);
      expect(trust[0], key).toBeLessThanOrEqual(value);
      expect(value, key).toBeLessThanOrEqual(trust[1]);
      expect(trust[1], key).toBeLessThanOrEqual(max);
    }
  });

  it("limits typed with twelve digits are accepted, a little more is not", () => {
    for (const [key, { min, max, scale }] of ENTRIES)
      for (const limit of [min, max]) {
        const text = twelveDigits(limit / scale);
        expect(readConstant(key, text), `${key} ${text}`).toHaveProperty(
          "value",
        );
        const away = limit === min ? -1 : 1;
        const beyond = limit + away * (Math.abs(limit) * 1e-6 || 1e-6);
        expect(readConstant(key, twelveDigits(beyond / scale)), key).toEqual({
          error: "limitError",
        });
      }
  });

  it("the ends of the trust range as they are shown give no warning, 1 % beyond does", () => {
    for (const [key, { trust, min, max }] of ENTRIES)
      for (const end of trust) {
        const read = readConstant(key, shownConstant(key, end));
        expect(read, key).toHaveProperty("value");
        const { value } = read as { value: number };
        expect(warningAt(key, value), key).not.toBe("trust");
        const away = (end === trust[0] ? -1 : 1) * Math.abs(end || 1) * 0.01;
        if (end + away >= min && end + away <= max)
          expect(warningAt(key, end + away), key).toBe("trust");
      }
  });

  it("what a field shows of a default is read back as the default", () => {
    for (const [key, { value, scale }] of ENTRIES)
      for (const text of [
        shownConstant(key, value),
        toTypeOver(value / scale, 6),
      ])
        expect(readConstant(key, text), key).toEqual({ value });
  });

  it("nothing warns with the defaults", () => {
    for (const [key] of ENTRIES)
      expect(warningOf(key, DEFAULTS), key).toBeUndefined();
  });
});

/** All numbers of a steady state by their path, without what it was computed from */
function resultsOf(simulation: Simulation, from: Patch, constants: Constants) {
  const state = solved(simulation, settingsWith(simulation, from), constants);
  const { settings: _, constants: __, ...results } = state;
  const numbers = new Map<string, number>();
  const collect = (value: unknown, path: string) => {
    if (typeof value === "number") numbers.set(path, value);
    else if (typeof value === "object" && value !== null)
      for (const [key, inner] of Object.entries(value))
        collect(inner, `${path}.${key}`);
  };
  collect(results, simulation);
  return numbers;
}

describe("in the simulations", () => {
  const SEMICONDUCTORS = ["Si", "Ge", "GaAs", "GaN"] as const;
  const SETTINGS: readonly (readonly [Simulation, Patch])[] = [
    ...([...SEMICONDUCTORS, "AlN"] as const).flatMap((material) => [
      ["crystal", { material, U: 20, light: 0.5, hnu: 3.5 }] as const,
      ["crystal", { material, NA: 3e17, T: 200, U: 20 }] as const,
    ]),
    ...SEMICONDUCTORS.flatMap((material) => [
      ["junction", { material, U: 0.3, light: 0.5, hnu: 3.5 }] as const,
      ["junction", { material, U: -3, metal: true, T: 350 }] as const,
    ]),
    ["crystal", { material: "SiO2" }],
    ["junction", { NA: 1e17, ND: 1e17, U: -8 }],
    // Avalanche and Zener effect at once
    ["junction", { NA: 5e17, ND: 5e17, U: -5 }],
    ["junction", { NA: 5e18, ND: 5e18, U: -3 }],
    ["junction", { NA: 1e20, ND: 1e20, U: 0.1 }],
    ["junction", { material: "Ge", NA: 1e19, ND: 1e19, U: 0.2 }],
    ["bipolar", {}],
    ["bipolar", { type: "pnp", NE: 1e19, T: 350 }],
    ["mosfet", {}],
    ["mosfet", { type: "pfet", T: 350, UBS: 1 }],
    ["mosfet", { NK: 1e18, dox: 3e-7 }],
  ];

  const byDefault = SETTINGS.map(([sim, from]) =>
    resultsOf(sim, from, DEFAULTS),
  );

  it("every constant changes some result and leaves all finite", () => {
    const without: string[] = [];
    const notFinite: string[] = [];
    for (const [key, { group, value }] of ENTRIES) {
      const other = value === 0 ? 0.1 : value * (value < 0 ? 0.7 : 1.3);
      const constants = constantsWith({ [key]: other });
      let hasChanged = false;
      SETTINGS.forEach(([sim, from], i) => {
        const results = resultsOf(sim, from, constants);
        for (const [path, was] of byDefault[i]) {
          const is = results.get(path);
          hasChanged ||= is !== was;
          if (Number.isFinite(was) && is !== undefined && !Number.isFinite(is))
            notFinite.push(`${key}: ${path}`);
        }
      });
      if (!hasChanged && group !== "limits" && group !== "detection")
        without.push(key);
    }
    expect(notFinite).toEqual([]);
    // It only changes the map.
    expect(without).toEqual(["RV"]);
  });

  it("nothing warns with all sliders at the beginning, in the middle and at the end", () => {
    for (const simulation of SIMULATIONS)
      for (const share of [0, 0.5, 1]) {
        const initial = INITIAL[simulation] as Settings;
        const settings = Object.fromEntries(
          parametersOf(simulation)
            .filter((name) => entryOf(simulation, name).scale !== "choice")
            .map((name) => [
              name,
              scaleOf(simulation, name, initial, DEFAULTS).valueAt(share),
            ]),
        );
        // It acts on nothing but the cases of the crystal.
        const changed = { thFreeze: 0.8 };
        const all = settingsWith(simulation, settings as Patch);
        expect(warningsOf(simulation, all, changed), simulation).toEqual([]);
      }
  });

  it("what a constant at an end of its trust range forbids has a warning", () => {
    let forbidden = 0;
    for (const simulation of SIMULATIONS)
      for (const [key, { trust }] of ENTRIES)
        for (const end of trust) {
          const changed = { [key]: end };
          const settings = INITIAL[simulation];
          if (!limitOf(simulation, settings, constantsWith(changed))) continue;
          forbidden++;
          const warnings = warningsOf(simulation, settings, changed);
          expect(warnings, `${key} = ${end}`).not.toEqual([]);
        }
    expect(forbidden).toBeGreaterThan(0);
  });
});
