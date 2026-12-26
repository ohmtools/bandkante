import { expect, it } from "vitest";

import { languageOf } from "~/lib/ohmtools/language";

import { expectClose, reference } from "../../test/reference";
import { type ChangedConstants, constantsWith, DEFAULTS } from "./constants";
import { allowed } from "./limits";
import { type Patch, settingsWith } from "./parameters";
import type { Simulation } from "./settings";
import {
  chartsIn,
  constantsIn,
  lensesIn,
  panelsIn,
  settingsIn,
  shadowsIn,
  simulationIn,
  temposIn,
} from "./storage";

type Given = Partial<Record<string, string>> & {
  languages?: string[];
  language?: string;
};
interface StoredShadow {
  id: string;
  color: string;
  constants: ChangedConstants;
  set: Patch;
}
type ByName<T> = Partial<Record<Simulation, T>>;
interface Expected {
  sim?: string;
  constants?: ChangedConstants;
  lens?: ByName<string>;
  chart?: ByName<string>;
  tempo?: ByName<object>;
  shadows?: ByName<StoredShadow[]>;
  panels?: string[];
  params?: ByName<Patch>;
  language?: string;
}

const { cases } = reference<Given, Expected>("app-storage");

const filled = (each: Readonly<Record<string, unknown>>) =>
  Object.fromEntries(
    Object.entries(each).filter(
      ([, value]) => value !== undefined && (value as unknown[]).length !== 0,
    ),
  );

const READ: {
  [Key in keyof Expected]-?: (given: Given) => unknown;
} = {
  sim: (given) => simulationIn(given["bandkante:sim"] ?? null),
  constants: (given) => constantsIn(given["bandkante:constants"] ?? null),
  lens: (given) => lensesIn(given["bandkante:lens"] ?? null),
  chart: (given) => chartsIn(given["bandkante:chart"] ?? null),
  tempo: (given) => filled(temposIn(given["bandkante:tempo"] ?? null)),
  panels: (given) => panelsIn(given["bandkante:panels"] ?? null) ?? ["measure"],
  shadows: (given) => filled(shadowsIn(given["bandkante:shadows"] ?? null)),
  params: (given) => {
    const { junction: _, ...others } = settingsIn(
      given["bandkante:params"] ?? null,
      DEFAULTS,
    );
    return others;
  },
  language: ({ "bandkante-locale": chosen, languages, language }) =>
    languageOf(chosen ?? null, languages?.length ? languages : [language!]),
};

const paramsOf = (each: ByName<Patch>) =>
  Object.fromEntries(
    Object.entries(each).map(([sim, set]) => [
      sim,
      settingsWith(sim as Simulation, set),
    ]),
  );

const shadowsOf = (each: ByName<StoredShadow[]>) =>
  Object.fromEntries(
    Object.entries(each).map(([sim, shadows]) => [
      sim,
      shadows.map(({ set, ...shadow }) => ({
        ...shadow,
        params: settingsWith(sim as Simulation, set),
      })),
    ]),
  );

it.each(cases)("$name", ({ given, expected, tolerance = 0 }) => {
  const [key] = Object.keys(expected) as (keyof Expected)[];
  const found = READ[key](given);
  const { shadows, params } = expected;
  if (params) return expect(found).toEqual(paramsOf(params));
  if (!shadows) return expect(found).toEqual(expected[key]);
  const wanted = shadowsOf(shadows);
  expectClose(found, wanted, tolerance);
  expect(Object.keys(found as object)).toEqual(Object.keys(wanted));
  for (const [sim, list] of Object.entries(wanted))
    expect((found as ByName<unknown[]>)[sim as Simulation]).toHaveLength(
      list.length,
    );
});

it("gives the shadows of a storage back as they were, always within the limits", () => {
  const shadow = {
    id: "a",
    params: settingsWith("junction", { U: 0.95 }),
    constants: { jMax: 2 },
    color: "blue",
  };
  const [read] = shadowsIn(JSON.stringify({ junction: [shadow] })).junction;
  const constants = constantsWith(read.constants);
  expect(allowed("junction", read.params, constants)).toBe(read.params);
  const again = shadowsIn(JSON.stringify({ junction: [read] })).junction;
  expect(again).toEqual([read]);
});
