import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import { type ChangedConstants, CONSTANTS, constantsWith } from "./constants";
import { DEFAULTS } from "./constants";
import data from "./data/formulas.json";
import type { State } from "./device";
import { solved } from "./devices";
import {
  digitsOf,
  explain,
  explanationOf,
  type FormulaKey,
  formulaOf,
  FORMULAS,
  shownQuantity,
  shownValue,
} from "./formulas";
import { evaluate } from "./formulas.testing";
import { isMirrored } from "./mirror";
import { allowed } from "./limits";
import { settingsWith } from "./parameters";
import { QUANTITIES, type Quantity } from "./quantities";
import type { Material, Simulation } from "./settings";

const KEYS = Object.keys(FORMULAS) as FormulaKey[];
const QUANTITY_KEYS = Object.keys(QUANTITIES) as Quantity[];

const stateOf = (
  simulation: Simulation,
  from: object,
  constants: ChangedConstants = {},
): State => {
  const all = constantsWith(constants);
  const settings = settingsWith(simulation, from);
  return solved(simulation, allowed(simulation, settings, all), all);
};

type Filled = {
  latex: string;
  digits: number;
  filled: string;
  result: string;
  legend: {
    symbol: string;
    name: string;
    constant?: string;
    value: string;
  }[];
};

describe("what stands in the popover for given numbers", () => {
  const { cases } = reference<
    {
      formula: FormulaKey;
      quantity: Quantity;
      mirrored: boolean;
      material: Material;
      numbers: Record<string, number>;
      result: number;
    },
    Filled
  >("values-filled");

  it.each(cases)("$name", ({ given, expected }) => {
    const { formula, quantity, numbers, result } = given;
    const { tex, digits, filled, legend, ...explanation } = explain(
      formula,
      quantity,
      { of: (name) => numbers[name], result },
      given,
    );
    expect({
      latex: tex,
      digits,
      filled,
      result: explanation.result,
      legend: legend.map(({ symbol, name, constant, value }) => ({
        symbol,
        name: name.de,
        ...(constant && { constant }),
        value,
      })),
    }).toEqual(expected);
  });
});

type InSetting = {
  formulas: Record<string, FormulaKey>;
  results: Record<string, number | "NaN">;
  digits: Record<string, number>;
  numbers: Record<string, number | "NaN">;
};

/** The reference counts the cone of light in whole cells of a grid, one too wide. */
const isLit = ({ simulation, settings }: State) =>
  simulation === "crystal" && settings.light > 0;

const inSettings = reference<
  { sim: Simulation; from: object },
  InSetting,
  { constants?: ChangedConstants }
>("values-formulas").cases;

/** The formula with its numbers as exact as they are */
function filledExactly(state: State, key: FormulaKey) {
  const { filled, mirrored } = FORMULAS[key];
  const template = (isMirrored(state.settings) && mirrored?.filled) || filled;
  const material =
    "material" in state.settings ? state.settings.material : "Si";
  return template.replace(/<(\w+)>/g, (_, name: string) => {
    const constant = data.constants.includes(name)
      ? (state.constants as Record<string, number>)[
          name in CONSTANTS ? name : `${name}_${material}`
        ]
      : undefined;
    return String(constant ?? shownValue(state, name as Quantity));
  });
}

const SUMS_OF_CURRENTS: readonly FormulaKey[] = [
  ...(["j", "jS", "jCrystal", "jEsum", "jEparts", "jBdiff", "jCdiff"] as const),
  ...(["ID", "IDP", "IDrev", "IDPrev"] as const),
];

describe("which formula a value has, and that it gives the value", () => {
  it.each(inSettings)("$name", ({ given, constants, expected, tolerance }) => {
    const state = stateOf(given.sim, given.from, constants);
    const { formulas, results, digits, numbers } = expected;
    const quantities = Object.keys(formulas) as Quantity[];

    const found = quantities.map((name) => [name, formulaOf(state, name)]);
    expect(Object.fromEntries(found)).toEqual(formulas);
    // A part of a current is as exact as the whole.
    const floor = 1e-9 * Math.abs(Number(results.j ?? 0));
    for (const [name, value] of Object.entries({ ...results, ...numbers })) {
      const actual = shownValue(state, name as Quantity);
      if (value === "NaN") expect(actual, name).toBeNaN();
      else {
        const room = isLit(state) ? 0.01 : name === "gm" ? 5e-3 : tolerance!;
        expectClose(actual, value, room, floor, name);
      }
    }

    for (const quantity of quantities) {
      const key = formulas[quantity];
      const { filled, ...explanation } = explanationOf(state, quantity)!;
      if (quantity in digits)
        expect(
          Math.abs(explanation.digits - digits[quantity]),
          `digits of ${quantity}`,
        ).toBeLessThanOrEqual(1);
      const result = shownValue(state, quantity);
      if (!Number.isFinite(result)) {
        expect(explanation.result).toBe("–");
        continue;
      }
      const isRough = filled.includes("\\approx");
      const exactly = evaluate(filledExactly(state, key));
      expectClose(exactly, result, isRough ? 0.1 : 1e-3, 1e-30, key);
      const room = SUMS_OF_CURRENTS.includes(key) ? 0.1 : 0.02;
      expectClose(evaluate(filled), exactly, room, 1e-30, `${key} rounded`);
      // A sign right behind an operator would need brackets.
      expect(filled).not.toMatch(/(?:[+-]|\\cdot|\/)\s*(?:\\\\ &\\quad )?-/);
    }
  });

  it("the field in the oxide is shown without its sign, as its formula has it", () => {
    for (const type of ["nfet", "pfet"]) {
      const state = stateOf("mosfet", { type, UGS: -2 });
      expect(state.values.Eox).toBeLessThan(0);
      const { value } = shownQuantity(state, "Eox");
      expect(value).toMatch(/^\d/);
      expect(explanationOf(state, "Eox")!.result).toBe(value);
    }
  });

  it("every formula is chosen somewhere", () => {
    const chosen = inSettings.flatMap(({ expected }) =>
      Object.values(expected.formulas),
    );
    // No case of the reference needs them: they have tests of their own.
    expect(KEYS.filter((key) => !chosen.includes(key))).toEqual([
      "UDsMin",
      "Breverse",
    ]);
  });

  it("the emitter's parts are not its current where the bulk carries most of it", () => {
    const N = 1e16;
    const from = { NE: N, NB: N, NC: N, UBE: 0.76, UCE: -0.25 };
    const state = stateOf("bipolar", from);
    expect(explanationOf(state, "jE")).toMatchObject({
      key: "jEsum",
      digits: 6,
    });
  });

  it("with a metal nothing of a p region is named", () => {
    const quantities = ["j", "UD", "w", "Emax", "barrier"] as const;
    for (const U of [-10, -1, 0, 0.3])
      for (const Wn of [1e-4, 300e-4]) {
        const from = { metal: true, ND: 1e14, Wn, U };
        const state = stateOf("junction", from);
        for (const quantity of quantities) {
          const { legend } = FORMULAS[formulaOf(state, quantity)!];
          for (const name of ["NA", "Wp", "wp", "pp0", "nEdge"])
            expect(legend, quantity).not.toContain(name);
        }
      }
  });

  it("a quantity without a formula has none", () => {
    expect(explanationOf(stateOf("junction", {}), "Tj")).toBeUndefined();
  });
});

describe("the register of formulas", () => {
  it("each place is in the legend, each entry of the legend has a place", () => {
    for (const key of KEYS) {
      const { filled, mirrored, legend } = FORMULAS[key];
      for (const template of [filled, mirrored?.filled ?? filled]) {
        const places = [...template.matchAll(/<(\w+)>/g)].map(
          ([, name]) => name,
        );
        expect([...new Set(places)].sort(), key).toEqual([...legend].sort());
      }
      for (const name of legend) {
        const isConstant =
          data.constants.includes(name) &&
          (name in CONSTANTS || `${name}_Si` in CONSTANTS);
        expect(isConstant || name in QUANTITIES, `${key} ${name}`).toBe(true);
      }
    }
  });

  it("the mirrored of a mirrored quantity leads back to it", () => {
    for (const key of QUANTITY_KEYS) {
      const { mirrored } = QUANTITIES[key];
      if (mirrored) expect(QUANTITIES[mirrored].mirrored, key).toBe(key);
    }
  });

  it("no line has more than three numbers: of a fraction the wider half counts, an exponent half", () => {
    const widthOf = (line: string): number => {
      const reduced = line
        .replace(
          /\\frac(?:\{([^{}]*)\}|(\d))\{([^{}]*)\}/g,
          (_, top: string, digit: string, bottom: string) =>
            "#".repeat(Math.max(widthOf(top ?? digit), widthOf(bottom))),
        )
        .replace(/\^\{([^{}]*)\}/g, (_, power: string) =>
          "~".repeat(widthOf(power)),
        );
      return (
        [...reduced.matchAll(/<\w+>|#/g)].length +
        [...reduced.matchAll(/~/g)].length / 2
      );
    };
    for (const key of KEYS) {
      const { filled, mirrored } = FORMULAS[key];
      for (const template of [filled, mirrored?.filled ?? filled])
        for (const line of template.split("\\\\"))
          expect(widthOf(line), `${key}: ${line}`).toBeLessThanOrEqual(3);
    }
  });

  it("no line of a formula is longer than 45 characters", () => {
    for (const key of KEYS)
      for (const line of [
        FORMULAS[key].tex,
        FORMULAS[key].mirrored?.tex ?? "",
      ].flatMap((tex) => tex.split("\\\\"))) {
        const characters = line
          .replace(/\\(?:begin|end)\{aligned\}|\\mathrm/g, "")
          .replace(/\\[a-zA-Z]+/g, "x")
          .replace(/\\.|[{}^_&\s]/g, "");
        expect(characters.length, line).toBeLessThanOrEqual(45);
      }
  });

  it("for pnp and pFET no quantity of the other type is named", () => {
    const ofMirrored = inSettings
      .filter(({ given: { sim, from } }) => isMirrored(settingsWith(sim, from)))
      .flatMap(({ expected }) => Object.values(expected.formulas));
    for (const key of new Set(ofMirrored)) {
      const { tex, mirrored } = FORMULAS[key];
      // The current of the emitter is made of both.
      if (key !== "jEparts" && key !== "gammaAlone")
        expect(mirrored?.tex ?? tex, key).not.toMatch(/_(?:n|\{n)/);
    }
  });

  it("where the size of the terms is given in words, it is computed", () => {
    const inWords = KEYS.filter(
      (key) => typeof FORMULAS[key].cancels === "string",
    );
    expect(inWords.filter((key) => !key.startsWith("Uth")).sort()).toEqual([
      "Bfactors",
      "Breverse",
      "UD",
      "UDs",
      "j",
      "nFermi",
      "pFermi",
    ]);
    const of = (name: string) => (name.startsWith("W") ? 170 : 1.7);
    for (const key of inWords) {
      const result = key === "Bfactors" ? 1e3 : 1e-3;
      expect(digitsOf(key, { of, result }), key).toBeGreaterThan(4);
    }
  });
});

it("what the junction of the collector adds is no part of B, γ and α_T, nor of their formulas", () => {
  for (const type of ["npn", "pnp"])
    for (const from of [
      { UBE: 0.02 },
      { UBE: 0.3 },
      { UBE: 0.3, T: 450 },
      { UBE: 0.7, UCE: 0.1 },
      { NB: 5e17, NC: 5e17, UCE: 6.1 },
    ])
      for (const quantity of ["B", "gamma", "alphaT"] as const) {
        const state = stateOf("bipolar", { type, ...from });
        const { filled } = explanationOf(state, quantity)!;
        const shown = shownValue(state, quantity);
        expectClose(evaluate(filled), shown, 0.02);
      }
});

describe("the transconductance around the threshold", () => {
  it.each([
    { type: "nfet" },
    { type: "pfet" },
    { type: "nfet", UDS: 0.05 },
    { type: "nfet", UDS: -0.4 },
    { type: "pfet", UDS: -0.4, T: 400 },
  ])("is never more than a tenth off: %o", (from) => {
    for (let UGS = -0.3; UGS <= 1.5; UGS += 0.01) {
      const state = stateOf("mosfet", { ...from, UGS });
      const key = formulaOf(state, "gm")!;
      expectClose(
        evaluate(filledExactly(state, key)),
        shownValue(state, "gm"),
        key.startsWith("gmNear") ? 1e-3 : 0.1,
        0,
        `${key} at ${UGS} V`,
      );
    }
  });

  it("has the whole formula at the threshold itself", () => {
    const { values } = stateOf("mosfet", {});
    const state = stateOf("mosfet", { UGS: values.Uth });
    expect(formulaOf(state, "gm")).toBe("gmNear");
  });
});

it("the default constants are those of the register", () => {
  expect(stateOf("crystal", {}).constants).toEqual(DEFAULTS);
});

it("the built-in voltage of a metal contact is what its formula gives with a low barrier, too", () => {
  const from = { metal: true, ND: 2e15, T: 440 };
  const state = stateOf("junction", from, { PhiB_Si: 0.3 });
  const { key, filled } = explanationOf(state, "UD")!;
  expect(key).toBe("UDsMin");
  expectClose(evaluate(filled), shownValue(state, "UD"), 0.02);
});

it.each([
  { UBE: 0.3 },
  { type: "pnp", UBE: 0.3 },
  { UBE: 0.02 },
  { T: 450, UBE: 0.1 },
  { type: "pnp", T: 450, UBE: 0.1 },
])("at small currents B leaves the reverse current out: %o", (from) => {
  const state = stateOf("bipolar", from);
  const { key, filled } = explanationOf(state, "B")!;
  expect(["Breverse", "Bfactors"]).toContain(key);
  expectClose(evaluate(filled), shownValue(state, "B"), 0.02);
  expect(formulaOf(state, "jC")).toBe("jCdiff");
});

it("a negative barrier of a metal contact has brackets behind the minus", () => {
  const state = stateOf("junction", { metal: true }, { PhiB_Si: -0.1 });
  const { filled } = explanationOf(state, "j")!;
  expect(filled).not.toMatch(/-\s*-/);
  expect(filled).not.toContain("((");
});

it("the electrons of a crystal drift against the field, the holes along it (p. 63, 70)", () => {
  const state = stateOf("crystal", { U: 2 });
  const { legend } = explanationOf(state, "j")!;
  const shown = (symbol: string) =>
    legend.find((line) => line.symbol === symbol)!.value;
  expect(shown("v_p")).not.toMatch(/^[-−]/);
  expect(shown("v_n")).toMatch(/^[-−]/);
});

it.each(["alphaT", "alphaTcosh", "ID", "IDP", "IDrev", "IDPrev"] as const)(
  "says that %s is derived from its pages, which show neither 1/cosh nor F(u) (p. 190, 274–279, 299, 320)",
  (key) => {
    expect(FORMULAS[key].tex).toMatch(/\\cosh|F\(u\)/);
    expect(FORMULAS[key].how).toBe("derived");
  },
);

it.fails(
  "the formula of γ gives the value that is shown in saturation beyond U_D, too",
  () => {
    const layers = { NE: 1e17, WE: 1e-4, NB: 1e15, WB: 1e-4, NC: 3e15 };
    const from = { ...layers, WC: 1e-3, tau0: 1e-6, UBE: 0.9, UCE: 0.1 };
    const state = stateOf("bipolar", from);
    const { filled } = explanationOf(state, "gamma")!;
    expectClose(evaluate(filled), shownValue(state, "gamma"), 0.02);
  },
);

it.fails(
  "the formula of γ gives the value that is shown where the base is almost punched through, too",
  () => {
    const from = { NB: 1e17, NC: 1e17, WB: 3e-5, UBE: 0.07, UCE: 4.985 };
    const state = stateOf("bipolar", from);
    const { filled } = explanationOf(state, "gamma")!;
    expectClose(evaluate(filled), shownValue(state, "gamma"), 0.02);
  },
);
