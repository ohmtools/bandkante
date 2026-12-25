import {
  type ChangedConstants,
  type Constant,
  type Constants,
  constantsWith,
  DEFAULTS,
} from "~/lib/constants";
import type { State } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import type { Settings } from "~/lib/parameters";
import { type MaterialAt, materialAt } from "~/lib/physics";
import type { Region } from "~/lib/profile";
import type { Simulation } from "~/lib/settings";

/** By the keys of their texts, in the order in which they are named */
export type Assumption =
  "doping" | "boltzmann" | "barrier" | "collisions" | "solver" | "limits";

/** Between two collisions a carrier flies about this fast, cm/s. */
const THERMAL_VELOCITY = 1e7;

/** Densities of donors and acceptors of the regions that have one kind only */
function dopingsOf(state: State): { n: number[]; p: number[] } {
  switch (state.simulation) {
    case "crystal":
      return { n: [], p: [] };
    case "junction": {
      const { NA, ND, metal } = state.settings;
      return { n: [ND], p: metal ? [] : [NA] };
    }
    case "bipolar": {
      const { type, NE, NB, NC } = state.settings;
      return type === "npn"
        ? { n: [NE, NC], p: [NB] }
        : { n: [NB], p: [NE, NC] };
    }
    case "mosfet": {
      const { type, NA } = state.settings;
      return type === "nfet" ? { n: [], p: [NA] } : { n: [NA], p: [] };
    }
  }
}

function isFarFromEdges(state: State, { NLT, NVT, UT }: MaterialAt) {
  if (state.simulation === "crystal") {
    const { WLF = NaN, WFV = NaN } = state.values;
    return Math.min(WLF, WFV) >= 3 * UT;
  }
  const { n, p } = dopingsOf(state);
  const isBelow = (states: number) => (N: number) => N <= Math.exp(-3) * states;
  return n.every(isBelow(NLT)) && p.every(isBelow(NVT));
}

/** Diffusion voltage, the smallest one if there are several */
function barrierOf(state: State, { UT, lnNi }: MaterialAt) {
  switch (state.simulation) {
    case "crystal":
      return Infinity;
    case "junction":
      return state.values.UD ?? Infinity;
    case "bipolar":
      return Math.min(state.UDBE, state.UDBC);
    case "mosfet":
      return 2 * UT * (Math.log(state.settings.NA) - lnNi);
  }
}

const isNeutral = ({ kind }: Region) =>
  kind === "n" || kind === "p" || kind === "intrinsic";

function collidesOften(state: State) {
  if (state.simulation === "mosfet" || state.case === "punch") return true;
  const { Dn = 0, Dp = 0, DB = 0 } = state.values;
  const freePath = (3 * Math.max(Dn, Dp, DB)) / THERMAL_VELOCITY;
  return state.regions
    .filter(isNeutral)
    .every(({ from, to }) => freePath <= (to - from) / 5);
}

export function violated(
  simulation: Simulation,
  settings: Settings,
  constants: Constants,
): Assumption[] {
  const state: State = DEVICES[simulation].solve(settings as never, constants);
  const material =
    state.simulation === "crystal" || state.simulation === "junction"
      ? state.settings.material
      : "Si";
  if (material === "SiO2") return [];
  const limits = DEVICES[simulation].limits(state as never);
  const at = materialAt(material, state.settings.T, constants);
  const { n, p } = dopingsOf(state);
  const holds: Record<Assumption, boolean> = {
    doping: at.ni <= Math.min(...n, ...p) / 10,
    boltzmann: isFarFromEdges(state, at),
    barrier: barrierOf(state, at) >= 4 * at.UT,
    collisions: collidesOften(state),
    solver: !limits.includes("solver"),
    limits: limits.length === 0 || limits.includes("solver"),
  };
  return (Object.keys(holds) as Assumption[]).filter((key) => !holds[key]);
}

/** What only the changed constants violate, each with those whose reset alone cures it, else with all */
export function warningsOf(
  simulation: Simulation,
  settings: Settings,
  changed: ChangedConstants,
): { assumption: Assumption; constants: Constant[] }[] {
  const keys = Object.keys(changed) as Constant[];
  const now = violated(simulation, settings, constantsWith(changed));
  if (!keys.length || !now.length) return [];
  const byDefault = violated(simulation, settings, DEFAULTS);
  const withoutOne = keys.map((key) => {
    const { [key]: _, ...others } = changed;
    return violated(simulation, settings, constantsWith(others));
  });
  return now
    .filter((assumption) => !byDefault.includes(assumption))
    .map((assumption) => {
      const cures = keys.filter((_, i) => !withoutOne[i].includes(assumption));
      return { assumption, constants: cures.length ? cures : keys };
    });
}
