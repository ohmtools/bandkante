import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import { type ChangedConstants, constantsWith, DEFAULTS } from "./constants";
import { toTypeOver } from "./numbers";
import {
  entryOf,
  INITIAL,
  isSameValue,
  type Parameter,
  parametersOf,
  type Settings,
  SIMULATIONS,
} from "./parameters";
import {
  afterKey,
  readParameter,
  type Scale,
  scaleFrom,
  scaleOf,
  writtenEnds,
  writtenParameter,
  writtenRange,
} from "./scales";
import type { Material, Simulation } from "./settings";

type Slider = { sim: Simulation; key: Parameter; material?: Material };

const settingsOf = (sim: Simulation, more: object = {}) =>
  ({ ...INITIAL[sim], ...more }) as Settings;

const MIRRORED = { type: "pnp" };

describe("places on a slider", () => {
  const { cases, ...rest } = reference<
    Slider,
    { values: number[]; texts?: string[] } & Partial<
      Record<"ends" | "endsMirrored", string[]>
    >,
    { constants?: ChangedConstants }
  >("values-scales");
  const positions = rest.positions as number[];

  it.each(cases)("$name", ({ given, constants, expected, tolerance }) => {
    const { sim, key, ...more } = given;
    const settings = settingsOf(sim, more);
    const all = constantsWith(constants ?? {});
    const scale = scaleOf(sim, key, settings, all);
    const values = positions.map(scale.valueAt);
    expectClose(values, expected.values, tolerance!);
    if (expected.texts)
      expect(
        values.map((value) =>
          writtenParameter(sim, key, value, settings, "de"),
        ),
      ).toEqual(expected.texts);
    if (expected.ends)
      expect(writtenEnds(sim, key, settings, all)).toEqual(expected.ends);
    if (expected.endsMirrored)
      expect(
        writtenEnds(sim, key, settingsOf(sim, { ...more, ...MIRRORED }), all),
      ).toEqual(expected.endsMirrored);
  });
});

describe("a value as text", () => {
  const { cases } = reference<
    { value: number; sim: Simulation; parameter?: Parameter },
    { shown: string }
  >("values-numbers");

  it.each(cases.filter(({ given }) => given.parameter))(
    "$name",
    ({ given: { sim, parameter, value }, expected }) =>
      expect(writtenParameter(sim, parameter!, value, INITIAL[sim], "de")).toBe(
        expected.shown,
      ),
  );

  it("pnp and pFET show the real sign, none is said in both languages", () => {
    const pnp = settingsOf("bipolar", MIRRORED);
    const write = (parameter: Parameter, value: number) =>
      writtenParameter("bipolar", parameter, value, pnp, "en");
    expect(write("UBE", 0.65)).toBe("−650 mV");
    expect(write("UCE", 0)).toBe("0 V");
    expect(write("NB", 1e17)).toBe("10¹⁷ cm⁻³");
    const written = writtenParameter("crystal", "NA", 0, INITIAL.crystal, "en");
    expect(written).toBe("none");
  });

  it("the range of a field", () => {
    const range = (sim: Simulation, parameter: Parameter, more = {}) =>
      Object.values(
        writtenRange(sim, parameter, settingsOf(sim, more), DEFAULTS),
      ).join(" ");
    expect(range("bipolar", "UBE", MIRRORED)).toBe("range −0,900 V 5,00 V");
    expect(range("junction", "Wp")).toBe("range 0,100 µm 300 µm");
    expect(range("mosfet", "NK")).toBe("rangeWithNone 10¹⁵ cm⁻³ 10¹⁸ cm⁻³");
  });
});

/** One key after the other; the last value that no key set stays a stop. */
function afterKeys(scale: Scale, value: number, keys: readonly string[]) {
  let at = value;
  return keys.map((key) => (at = afterKey(scale, key, at, value)!));
}

/** Every slider there is, with each material */
const SLIDERS = SIMULATIONS.flatMap((sim) => {
  const materials = entryOf(sim, "material")?.choices as Material[] | undefined;
  return parametersOf(sim)
    .filter((name) => entryOf(sim, name).step)
    .flatMap((name) =>
      (name === "U" && materials ? materials : [undefined]).map((material) => ({
        sim,
        name,
        material,
      })),
    );
}).map(({ sim, name, material }) => {
  const settings = settingsOf(sim, material && { material });
  return {
    title: [sim, name, material].filter(Boolean).join(" "),
    sim,
    name,
    settings,
    scale: scaleOf(sim, name, settings, DEFAULTS),
  };
});

/** U_BC on the map */
const UBC = scaleFrom({
  scale: "power",
  power: { a: 0.9, ka: 1, b: 10, kb: 2 },
  min: -10,
  max: 0.9,
  step: 0.005,
});

describe("keys on a slider", () => {
  const { cases } = reference<
    Slider & { value: number },
    { values: number[] },
    { keys: string[] }
  >("values-keys");

  it.each(cases)("$name", ({ given, keys, expected, tolerance }) => {
    const { sim, key, value, ...more } = given;
    const scale = scaleOf(sim, key, settingsOf(sim, more), DEFAULTS);
    const values = afterKeys(scale, value, keys);
    expectClose(values, expected.values, tolerance!);
    expected.values.forEach((expectedValue, i) => {
      if (expectedValue === 0) expect(values[i]).toBe(0);
    });
  });

  it.each(SLIDERS)(
    "$title: one step from each step to the next",
    ({ scale }) => {
      const { step, none, valueAt } = scale;
      const count = Math.round(1 / step);
      const steps = Array.from({ length: count + 1 }, (_, i) => i * step)
        .filter((share) => share === 0 || share >= none - 1e-9)
        .map(valueAt);
      expect(steps[0]).toBe(none ? 0 : scale.min);
      expect(steps.at(-1)).toBe(scale.max);
      steps.forEach((value, i) => {
        const [before, after] = [steps[i - 1] ?? value, steps[i + 1] ?? value];
        expect(afterKey(scale, "ArrowRight", value, value)).toBe(after);
        expect(afterKey(scale, "ArrowDown", value, value)).toBe(before);
        expect(afterKey(scale, "Home", value, value)).toBe(steps[0]);
        expect(afterKey(scale, "End", value, value)).toBe(scale.max);
      });
    },
  );

  it.each([...SLIDERS, { title: "U_BC", scale: UBC }])(
    "$title: a step has its place",
    ({ scale }) => {
      for (let share = scale.none; share <= 1; share += scale.step)
        expect(scale.shareOf(scale.valueAt(share))).toBeCloseTo(share, 9);
    },
  );

  it.each([
    ...SLIDERS.filter(({ sim, name }) => entryOf(sim, name).modelUnit === "V"),
    { title: "U_BC", scale: UBC },
  ])("$title: away from 0 V and back is 0 V", ({ scale }) => {
    const back = (away: string, home: string, count: number) =>
      afterKeys(scale, 0, [
        ...Array<string>(count).fill(away),
        ...Array<string>(count).fill(home),
      ]).at(-1);
    for (const count of [1, 7, 45, 67, 99]) {
      expect(back("ArrowRight", "ArrowLeft", count)).toBe(0);
      expect(back("ArrowDown", "ArrowUp", count)).toBe(0);
    }
    const tenPages = Array<string>(10).fill("PageUp");
    expect(afterKeys(scale, 0, ["Home", ...tenPages]).at(-1)).toBe(0);
  });

  it("no other key moves one", () => {
    for (const key of ["a", "Enter", "Tab", " ", "toString"])
      expect(afterKey(UBC, key, 0, 0)).toBeUndefined();
  });
});

it.each(SLIDERS)(
  "$title: what a field shows of a step is read back as that step",
  ({ sim, name, settings, scale }) => {
    const { factor } = entryOf(sim, name).field!;
    for (let share = 0; share <= 1.0001; share += scale.step) {
      const value = scale.valueAt(share);
      const text = toTypeOver(value / factor);
      const read = readParameter(text, sim, name, settings, DEFAULTS);
      expect(read, text).toHaveProperty("value");
      expectClose((read as { value: number }).value, value, 5.01e-4);
    }
  },
);

it("the highest voltage is taken as the range names it and as the field shows it", () => {
  const settings = settingsOf("junction", { material: "GaAs" });
  for (let Wg = 1.21; Wg <= 4; Wg += 0.01) {
    const slider = [
      "junction",
      "U",
      settings,
      constantsWith({ Wg_GaAs: Wg }),
    ] as const;
    const { max } = scaleOf(...slider);
    const named = writtenRange(...slider).max.replace(" V", "");
    for (const text of [named, toTypeOver(max)]) {
      const read = readParameter(text, ...slider);
      expect(read, text).toHaveProperty("value");
      expectClose((read as { value: number }).value, max, 5.01e-3);
    }
  }
});

it("two values are the same within a rounding", () => {
  expect(isSameValue(0.1 + 0.2, 0.3)).toBe(true);
  expect(isSameValue(0, 1e-13)).toBe(false);
});

it("light that is on is not written as none", () => {
  const settings = settingsOf("junction");
  const read = readParameter("0,4", "junction", "light", settings, DEFAULTS);
  const light = "value" in read ? read.value : 0.01;
  const shown = writtenParameter("junction", "light", light, settings, "de");
  expect(shown).toBe("0,4 %");
  expect(light).toBeCloseTo(0.004);
});
