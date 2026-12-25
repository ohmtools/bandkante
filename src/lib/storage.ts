import { checked, isRecord } from "~/lib/checked";
import {
  type ChangedConstants,
  changedOnly,
  type Constants,
  constantsWith,
} from "~/lib/constants";
import { DEVICES } from "~/lib/devices";
import { isLensOf, type Lens, LENSES } from "~/lib/lenses";
import { allowed } from "~/lib/limits";
import { SIMULATIONS } from "~/lib/parameters";
import type { SettingsOf, Simulation } from "~/lib/settings";
import {
  COLOURS,
  isSameShadow,
  MOST_SHADOWS,
  type Shadow,
} from "~/lib/shadows";
import { isTempo, type Tempo } from "~/lib/time";

/** Something of each simulation */
export type OfEach<T> = Readonly<Record<Simulation, T>>;

export const PANELS = ["measure", "map", "guide"] as const;
export type PanelName = (typeof PANELS)[number];

function parsed(text: string | null): unknown {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
}

export function ofEach<T>(make: (simulation: Simulation) => T): OfEach<T> {
  const entries = SIMULATIONS.map((simulation) => [
    simulation,
    make(simulation),
  ]);
  return Object.fromEntries(entries) as OfEach<T>;
}

/** What is stored for each simulation, `undefined` where there is nothing */
function eachIn(text: string | null) {
  const found = parsed(text);
  return (simulation: Simulation) =>
    isRecord(found) && Object.hasOwn(found, simulation)
      ? found[simulation]
      : undefined;
}

export function simulationIn(text: string | null): Simulation {
  const found = parsed(text);
  return SIMULATIONS.find((simulation) => simulation === found) ?? "junction";
}

export const constantsIn = (text: string | null): ChangedConstants =>
  changedOnly(parsed(text));

export function lensesIn(text: string | null): OfEach<Lens> {
  const found = eachIn(text);
  return ofEach((simulation) => {
    const lens = found(simulation);
    return isLensOf(simulation, lens) ? lens : LENSES[simulation][0];
  });
}

export function chartsIn(text: string | null): OfEach<string> {
  const found = eachIn(text);
  return ofEach((simulation) => {
    const charts = Object.keys(DEVICES[simulation].charts);
    return charts.find((chart) => chart === found(simulation)) ?? charts[0];
  });
}

export function temposIn(text: string | null): OfEach<Tempo | undefined> {
  const found = eachIn(text);
  return ofEach((simulation) => {
    const tempo = found(simulation);
    return isTempo(tempo) ? tempo : undefined;
  });
}

/** In the order in which they were opened; `null` on a first visit */
export function panelsIn(text: string | null): PanelName[] | null {
  const found = parsed(text);
  const isKnown = (name: unknown): name is PanelName =>
    PANELS.some((panel) => panel === name);
  return Array.isArray(found) && found.every(isKnown)
    ? [...new Set(found)]
    : null;
}

export function settingsIn(
  text: string | null,
  constants: Constants,
): { readonly [S in Simulation]: SettingsOf[S] } {
  const found = eachIn(text);
  return ofEach((simulation) =>
    checked(simulation, found(simulation), constants),
  ) as { [S in Simulation]: SettingsOf[S] };
}

function shadowIn(simulation: Simulation, found: unknown): Shadow | undefined {
  if (!isRecord(found)) return;
  const { id, params, constants } = found;
  const color = COLOURS.find((colour) => colour === found.color);
  const isWhole =
    typeof id === "string" &&
    isRecord(params) &&
    isRecord(constants) &&
    Object.values(constants).every((value) => typeof value === "number");
  if (!isWhole || !color) return;
  const changed = changedOnly(constants);
  const own = constantsWith(changed);
  const settings = allowed(simulation, checked(simulation, params, own), own);
  return { id, params: settings, constants: changed, color };
}

export function shadowsIn(text: string | null): OfEach<readonly Shadow[]> {
  const found = eachIn(text);
  return ofEach((simulation) => {
    const list = found(simulation);
    const shadows: Shadow[] = [];
    for (const one of Array.isArray(list) ? list : []) {
      const shadow = shadowIn(simulation, one);
      if (shadow && !shadows.some((other) => isSameShadow(other, shadow)))
        shadows.push(shadow);
    }
    return shadows.slice(0, MOST_SHADOWS);
  });
}
