import { checked } from "~/lib/checked";
import {
  type ChangedConstants,
  changedOnly,
  constantsWith,
} from "~/lib/constants";
import { isLensOf, type Lens } from "~/lib/lenses";
import {
  entryOf,
  parametersOf,
  type Settings,
  SIMULATIONS,
  type Values,
} from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

/** What a link says. People have links of this form since the first version. */
export interface Link {
  simulation: Simulation;
  settings: Settings;
  lens: Lens | null;
  /** These alone count; without them those that are stored */
  changed: ChangedConstants | null;
}

function written(value: number | string | boolean): string {
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "string") return value;
  const [plain, exponential] = [String(value), value.toExponential()].map(
    (text) => text.replace("+", ""),
  );
  return exponential.length < plain.length ? exponential : plain;
}

export function linkOf(
  simulation: Simulation,
  settings: Settings,
  lens: Lens,
  changed: ChangedConstants,
): string {
  const values: Values = settings;
  const said = new URLSearchParams([
    ["sim", simulation],
    ...parametersOf(simulation).map((name) => [name, written(values[name])]),
    ["lens", lens],
    ...Object.entries(changed).map(([key, value]) => [
      `c.${key}`,
      written(value),
    ]),
  ]);
  return `#${said}`;
}

const numberIn = (text: string) => (text.trim() ? Number(text) : undefined);

function valueIn(simulation: Simulation, name: string, text: string) {
  if (name === "metal") return { 0: false, 1: true }[text];
  return entryOf(simulation, name).scale === "choice" ? text : numberIn(text);
}

/** `null` without a simulation: then what is stored counts. */
export function readLink(hash: string): Link | null {
  const said = new Map<string, string>();
  for (const [name, text] of new URLSearchParams(hash.replace(/^#/, "")))
    if (!said.has(name)) said.set(name, text);

  const simulation = SIMULATIONS.find((one) => one === said.get("sim"));
  if (!simulation) return null;

  const named = parametersOf(simulation).filter((name) => said.has(name));
  const changed = changedOnly(
    Object.fromEntries(
      [...said]
        .filter(([name]) => name.startsWith("c."))
        .map(([name, text]) => [name.slice(2), numberIn(text)]),
    ),
  );
  const hasOwn =
    named.some((name) => !["lamp", "cut"].includes(name)) ||
    Object.keys(changed).length > 0;
  const found = Object.fromEntries(
    named.map((name) => [name, valueIn(simulation, name, said.get(name)!)]),
  );
  const lens = said.get("lens");
  return {
    simulation,
    settings: checked(simulation, found, constantsWith(changed)),
    lens: isLensOf(simulation, lens) ? lens : null,
    changed: hasOwn ? changed : null,
  };
}
