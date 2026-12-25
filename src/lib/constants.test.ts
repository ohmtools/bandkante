import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import {
  changedOnly,
  type Constant,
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
import { toTypeOver } from "./numbers";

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
