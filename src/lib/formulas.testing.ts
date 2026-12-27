import { CONSTANTS } from "./constants";
import quantities from "./data/quantities.json";
import { joinedInLatex } from "./numbers";

const UNITS = new Map<string, number>(
  [
    ...Object.entries(quantities.factors),
    ...Object.values(CONSTANTS).map(
      ({ unit, scale }) => [unit, scale] as const,
    ),
  ].map(([unit, factor]) => [joinedInLatex("", unit), factor]),
);
UNITS.set("\\,\\mathrm K", 1);

const UNIT = String.raw`\\,\\mathrm(?:\{(?:[^{}]|\{[^{}]*\})*\}| K)`;
const NUMBER = new RegExp(
  String.raw`(\d+(?:\\,\d{3})*(?:\{,\}\d+)?)(?: \\cdot 10\^\{(-?\d+)\})?(${UNIT})?`,
  "y",
);
/** As JavaScript writes them, for the numbers that are not rounded */
const EXACT = /\d+(?:\.\d+)?(?:e[+-]?\d+)?(?![\d{])/y;
const LAYOUT =
  /(?:\\\\|\\quad|\\(?:[bB]ig[lr]?|left|right)(?![a-z])|\\[, ]|&|\s)+/y;
const SIGN = /\\[a-z]+|F'|./y;

type Token = number | string;

function tokensOf(latex: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  const next = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const found = pattern.exec(latex);
    if (found) at = pattern.lastIndex;
    return found;
  };
  while (at < latex.length) {
    if (next(LAYOUT)) continue;
    const exact = next(EXACT);
    if (exact && !/^(?:\\,|\{,\}| \\cdot 10\^\{-?\d)/.test(latex.slice(at))) {
      tokens.push(Number(exact[0]));
      continue;
    }
    if (exact) at -= exact[0].length;
    const number = next(NUMBER);
    if (number) {
      const [, digits, exponent = "0", unit] = number;
      const plain = digits.replaceAll("\\,", "").replace("{,}", ".");
      const factor = unit ? UNITS.get(unit) : 1;
      if (factor === undefined) throw new Error(`No such unit: ${unit}`);
      tokens.push(Number(`${plain}e${exponent}`) * factor);
    } else tokens.push(next(SIGN)![0]);
  }
  return tokens;
}

/** The value of what stands behind the first = or ≈ of a filled formula, its F(u) and F'(u) included */
export function evaluate(latex: string): number {
  const [main, ...definitions] = latex
    .replace(/\\(?:begin|end)\{aligned\}/g, "")
    .replace("{-}", "-")
    .split(/(F'?)\(u\)\s*(?:=\{\}&|&=)/);
  const bodies = new Map<string, Token[]>();
  for (let i = 0; i < definitions.length; i += 2)
    bodies.set(definitions[i], tokensOf(definitions[i + 1]));
  const right = main.replace(/^.*?(?:=(?:\{\})?|\\approx)/s, "");
  return valueOf(tokensOf(right), bodies, NaN);
}

function valueOf(
  tokens: readonly Token[],
  functions: ReadonlyMap<string, Token[]>,
  u: number,
): number {
  let at = 0;
  const take = (expected?: Token) => {
    const token = tokens[at++];
    if (expected !== undefined && token !== expected)
      throw new Error(`${token} at ${at} of ${tokens.join(" ")}`);
    return token;
  };
  const enclosed = (end: string) => {
    const value = sum();
    take(end);
    return value;
  };
  const argument = (): number => {
    const token = take();
    return token === "{" ? enclosed("}") : Number(token);
  };
  const atom = (): number => {
    const token = take();
    if (typeof token === "number") return token;
    switch (token) {
      case "-":
        return -atom();
      case "(":
        return enclosed(")");
      case "[":
        return enclosed("]");
      case "|":
        return Math.abs(enclosed("|"));
      case "e":
        return Math.E;
      case "u":
        return u;
      case "\\frac":
        return argument() / argument();
      case "\\sqrt":
        return Math.sqrt(argument());
      case "\\tanh":
        return Math.tanh(atom());
      case "\\cosh":
        return Math.cosh(atom());
      case "\\ln":
        return Math.log(power());
      case "\\max":
      case "\\min": {
        take("(");
        const one = enclosed(",");
        const other = enclosed(")");
        return token === "\\max" ? Math.max(one, other) : Math.min(one, other);
      }
    }
    const body = functions.get(token);
    if (!body) throw new Error(`${token} in ${tokens.join(" ")}`);
    take("(");
    return valueOf(body, functions, enclosed(")"));
  };
  const power = (): number => {
    const base = atom();
    if (tokens[at] !== "^") return base;
    take();
    return base ** argument();
  };
  const product = (): number => {
    let value = power();
    while (tokens[at] === "\\cdot" || tokens[at] === "/")
      value = take() === "/" ? value / power() : value * power();
    return value;
  };
  const sum = (): number => {
    let value = 0;
    let sign = 1;
    if (tokens[at] === "-") {
      take();
      sign = -1;
    }
    for (;;) {
      value += sign * product();
      if (tokens[at] !== "+" && tokens[at] !== "-") return value;
      sign = take() === "+" ? 1 : -1;
    }
  };
  const value = sum();
  if (at < tokens.length) throw new Error(`${tokens[at]} is left over`);
  return value;
}
