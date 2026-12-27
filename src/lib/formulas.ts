import { type Constant, CONSTANTS } from "~/lib/constants";
import type { State, StateOf } from "~/lib/device";
import type { Both } from "~/lib/language";
import { isMirrored, mirrorOf, turned } from "~/lib/mirror";
import {
  inLatex,
  joined,
  joinedInLatex,
  withUnit,
  withUnitInLatex,
  written,
} from "~/lib/numbers";
import type { Values } from "~/lib/parameters";
import { LEAST_BARRIER } from "~/lib/physics";
import { QUANTITIES, type Quantity } from "~/lib/quantities";
import type { Material } from "~/lib/settings";

import data from "./data/formulas.json";

export type FormulaKey = keyof typeof data.formulas;

export interface Formula {
  result: Quantity;
  /** Of the lecture notes; `how` says when it does not stand there itself. */
  pages: string;
  how?: "derived" | "beyond";
  tex: string;
  /** With `<key>` in the place of each number of the legend */
  filled: string;
  legend: readonly string[];
  /** Three if not given */
  digits?: number;
  /** Terms that may nearly cancel, or how large they are */
  cancels?: readonly string[] | string;
  /** What reads otherwise for pnp and pFET */
  mirrored?: { tex?: string; filled?: string };
}

export const FORMULAS = data.formulas as unknown as Readonly<
  Record<FormulaKey, Formula>
>;

/** Where the numbers of a formula come from, in the units of the model with the signs that are shown */
export interface Numbers {
  of(name: string): number;
  result: number;
}

const DIGITS = 3;

/** How large the terms of a sum are where that is no number of its own: `cancels` says it in words. */
function sizeOfTerms(key: FormulaKey, { of, result }: Numbers): number {
  const size = (name: string) => Math.abs(of(name) || 0);
  switch (key) {
    case "nFermi":
      return (result * of("WLF")) / of("kT");
    case "pFermi":
      return (result * of("WFV")) / of("kT");
    case "UD":
      return 2 * of("UT");
    case "Breverse":
      return (
        Math.max(size("jC"), Math.abs(result) * size("jBC")) /
        Math.abs(of("jB") + of("jBC"))
      );
    case "Bfactors":
      return result * (1 + result);
    case "UDs":
      return of("UT") * (Math.abs(Math.log(of("NLT") / of("nn0"))) + 1);
    case "j": {
      const holes = (size("Dp") * size("pEdge")) / size("LpEff");
      const electrons = (size("Dn") * size("nEdge")) / size("LnEff");
      const others = size("jRLZ") + size("jBR") + size("jT") + size("jph");
      return (3 * size("q") * (holes + electrons) + others) / 2;
    }
    default: {
      const root = Math.sqrt(2 * size("phib300") + size("UBS"));
      const byDrain = size("sigmaD") * size("UDS");
      const byHeat = size("cT") * size("T");
      return (size("Ut0") + size("gammaBody") * root + byDrain + byHeat) / 2;
    }
  }
}

/** Digits with which the numbers, put in, still give the result: more where terms nearly cancel */
export function digitsOf(key: FormulaKey, numbers: Numbers): number {
  const { digits = DIGITS, cancels, legend } = FORMULAS[key];
  if (!cancels) return digits;
  const inLegend: Numbers = {
    ...numbers,
    of: (name) => (legend.includes(name) ? numbers.of(name) : 0),
  };
  const largest =
    typeof cancels === "string"
      ? sizeOfTerms(key, inLegend)
      : Math.max(...cancels.map((name) => Math.abs(numbers.of(name))));
  const lost = Math.log10(largest / Math.abs(numbers.result));
  return lost > 0.3 && lost < Infinity
    ? Math.min(12, digits + Math.ceil(lost))
    : digits;
}

/** With more digits than this another form of the same quantity is easier to read. */
const MOST_DIGITS = 5;

const materialOf = (state: State): Material =>
  "material" in state.settings ? state.settings.material : "Si";

/** Its full key, if the name in a legend is that of a constant */
const constantOf = (name: string, material: Material) =>
  data.constants.includes(name)
    ? ((name in CONSTANTS ? name : `${name}_${material}`) as Constant)
    : undefined;

/** The value of a quantity as it is shown: pnp and pFET with their signs; not a number where it means nothing */
export function shownValue(state: State, quantity: Quantity): number {
  const parameter = (state.settings as unknown as Values)[quantity];
  const value = state.values[quantity] ?? parameter;
  if (typeof value !== "number") return NaN;
  return quantity === "Eox"
    ? Math.abs(value)
    : turned(quantity, value, state.settings);
}

const numbersOf = (state: State, quantity: Quantity): Numbers => ({
  of(name) {
    const constant = constantOf(name, materialOf(state));
    return constant
      ? state.constants[constant]
      : shownValue(state, name as Quantity);
  },
  result: shownValue(state, quantity),
});

const needsMany = (state: State, quantity: Quantity, key: FormulaKey) =>
  digitsOf(key, numbersOf(state, quantity)) > MOST_DIGITS;

function formulaInCrystal(
  state: StateOf["crystal"],
  quantity: Quantity,
): FormulaKey | undefined {
  const { n = 0, p = 0 } = state.values;
  // Without doping both are nᵢ, but for rounding.
  const isMajorityN = n >= p * (1 - 1e-12);
  switch (quantity) {
    case "sigma":
    case "ni":
      return quantity;
    case "j":
      return "jCrystal";
    case "n":
    case "n0":
      if (!isMajorityN) return "nMin";
      return needsMany(state, quantity, "nMaj") ? "nFermi" : "nMaj";
    case "p":
    case "p0":
      if (isMajorityN && n > 0) return "pMin";
      return needsMany(state, quantity, "pMaj") ? "pFermi" : "pMaj";
  }
}

function formulaInJunction(
  { settings: { metal }, values, isAtContact }: StateOf["junction"],
  quantity: Quantity,
): FormulaKey | undefined {
  switch (quantity) {
    case "j":
      return metal ? "jS" : "j";
    case "UD":
      if (!metal) return "UD";
      return values.UD === LEAST_BARRIER ? "UDsMin" : "UDs";
    case "w":
      if (metal) return isAtContact ? "wReachS" : "wS";
      return isAtContact ? "wReach" : "w";
    case "Emax":
      if (!isAtContact) return "Emax";
      return metal ? "EmaxReachS" : "EmaxReach";
    case "barrier":
    case "lambda":
      return quantity;
  }
}

const isNear = (one: number, other: number) =>
  Math.abs(one - other) <= 1e-3 * Math.abs(other);

function formulaInBipolar(
  state: StateOf["bipolar"],
  quantity: Quantity,
): FormulaKey | undefined {
  const { jE = 0, jnE = 0, jpE = 0, jRLZ = 0 } = state.values;
  const { jB = 0, jC = 0, jnC = 0, jBC = 0 } = state.values;
  const { B = 0, gamma = 0, alphaT = 0 } = state.values;
  // Else what the collector's junction sends is part of the currents that are shown.
  const isRatio = B > 0 && isNear(B * jB, jC);
  switch (quantity) {
    case "jE": {
      // Beyond U_D and in punch-through the bulk adds a current.
      const isAll = Math.abs(jnE + jpE + jRLZ - jE) <= 1e-3 * Math.abs(jE);
      return isAll && needsMany(state, "jE", "jEsum") ? "jEparts" : "jEsum";
    }
    case "jB":
      return "jBdiff";
    case "jC":
      return isRatio ? "jCgain" : "jCdiff";
    case "Ln":
      return "LB";
    case "B":
      if (isRatio || !B) return "B";
      return isNear(B * (jB + jBC), jC - jBC) ? "Breverse" : "Bfactors";
    case "gamma":
      return isNear(gamma * jE, jnE) ? "gamma" : "gammaAlone";
    case "alphaT":
      return isNear(alphaT * jnE, jnC) ? "alphaT" : "alphaTcosh";
    case "wB":
      return quantity;
  }
}

/** The simplest form of the transconductance that is right within a tenth */
function formulaOfGm({ values, settings }: StateOf["mosfet"]) {
  const { a: forward, aRev = 0, gm, Ich, K, lambdaM, m, UT } = values;
  const a = forward ?? aRev;
  const UDS = Math.abs(settings.UDS);
  const modulated = K * (1 + lambdaM * UDS);
  const [key, value] =
    a <= 0
      ? (["gmSub", Math.abs(Ich) / (m * UT)] as const)
      : UDS < a
        ? (["gmTri", modulated * UDS] as const)
        : (["gmSat", modulated * a] as const);
  const isRight = Math.abs(value - Math.abs(gm)) <= 0.1 * Math.abs(gm);
  return isRight ? key : "gmNear";
}

function formulaInMosfet(
  state: StateOf["mosfet"],
  quantity: Quantity,
): FormulaKey | undefined {
  const { settings, values, constants } = state;
  const isSwapped = settings.UDS < 0;
  const type = isMirrored(settings) ? "P" : "";
  switch (quantity) {
    case "ID":
      return `ID${type}${isSwapped ? "rev" : ""}`;
    case "Uth": {
      const isLeast = 2 * values.phib300 - settings.UBS < constants.Umin;
      return `Uth${type}${isLeast ? "Min" : ""}${isSwapped ? "0" : ""}`;
    }
    case "UDSsat":
      return `UDSsat${isSwapped ? "Rev" : ""}${type}`;
    case "gm":
      return `${formulaOfGm(state)}${isSwapped ? "Rev" : ""}`;
    case "jG":
    case "Eox":
      return quantity;
  }
}

/** The formula that explains a value that is shown, in the form that fits this state */
export function formulaOf(
  state: State,
  quantity: Quantity,
): FormulaKey | undefined {
  switch (state.simulation) {
    case "crystal":
      return formulaInCrystal(state, quantity);
    case "junction":
      return formulaInJunction(state, quantity);
    case "bipolar":
      return formulaInBipolar(state, quantity);
    case "mosfet":
      return formulaInMosfet(state, quantity);
  }
}

export interface LegendRow {
  /** LaTeX */
  symbol: string;
  name: Both;
  kind: "parameter" | "constant" | "computed";
  /** Where its row leads in the settings */
  constant?: Constant;
  value: string;
}

/** A formula with everything that stands in its popover */
export interface Explanation extends Pick<Formula, "tex" | "pages" | "how"> {
  key: FormulaKey;
  digits: number;
  /** LaTeX with the numbers in the place of the symbols */
  filled: string;
  result: string;
  legend: LegendRow[];
}

/** There a negative number needs brackets, also where a line ends in between. */
const BEHIND_SIGN = /(?:[-+/]|\\cdot)[\s\\&]*(?:quad )?$/;

export function explain(
  key: FormulaKey,
  quantity: Quantity,
  numbers: Numbers,
  { mirrored, material }: { mirrored: boolean; material: Material },
): Explanation {
  const formula = FORMULAS[key];
  const digits = digitsOf(key, numbers);
  const { tex, filled } = { ...formula, ...(mirrored && formula.mirrored) };

  const inFormula = (name: string) => {
    const value = numbers.of(name);
    const constant = constantOf(name, material);
    if (!constant) return withUnitInLatex(value, name as Quantity, digits);
    const { scale, unit } = CONSTANTS[constant];
    return joinedInLatex(inLatex(value / scale, digits), unit);
  };
  const row = (name: string): LegendRow => {
    const value = numbers.of(name);
    const constant = constantOf(name, material);
    if (constant) {
      const { tex: symbol, de, en, scale, unit } = CONSTANTS[constant];
      return {
        symbol,
        name: { de, en },
        kind: "constant",
        constant,
        value: joined(written(value / scale), unit),
      };
    }
    const shown = QUANTITIES[name as Quantity];
    const {
      tex: symbol,
      de,
      en,
      kind,
    } = mirrored && shown.mirrored ? QUANTITIES[shown.mirrored] : shown;
    return {
      symbol,
      name: { de, en },
      kind,
      value: withUnit(value, name as Quantity),
    };
  };
  return {
    key,
    tex,
    pages: formula.pages,
    how: formula.how,
    digits,
    filled: filled.replace(/<(\w+)>/g, (_, name: string, at: number) => {
      const isBehindSign = BEHIND_SIGN.test(filled.slice(0, at));
      const number = inFormula(name);
      return isBehindSign && numbers.of(name) < 0 ? `(${number})` : number;
    }),
    result: withUnit(numbers.result, quantity),
    legend: formula.legend.map(row),
  };
}

/** What the popover of a value shows, `undefined` where the value has no formula */
export function explanationOf(
  state: State,
  quantity: Quantity,
): Explanation | undefined {
  const key = formulaOf(state, quantity);
  return (
    key &&
    explain(key, quantity, numbersOf(state, quantity), {
      mirrored: isMirrored(state.settings),
      material: materialOf(state),
    })
  );
}

/** Symbol, name and value of a quantity as they are shown */
export function shownQuantity(state: State, quantity: Quantity) {
  const { tex, text, de, en } = QUANTITIES[mirrorOf(quantity, state.settings)];
  return {
    tex,
    text,
    name: { de, en } satisfies Both,
    value: withUnit(shownValue(state, quantity), quantity),
  };
}
