import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { solved } from "~/lib/devices";
import { allowed, limitOf } from "~/lib/limits";
import {
  entryOf,
  INITIAL,
  type Parameter,
  parametersOf,
  type Settings,
  SIMULATIONS,
} from "~/lib/parameters";
import { chance } from "~/lib/particles/random";
import { placesOf } from "~/lib/places";
import { scaleOf } from "~/lib/scales";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { atRest, type Change, changeOf } from "./change";
import { glideOf, LIGHT } from "./glide";
import { TEMPO } from "./tempo";

/** Among them some that once jumped, went through a punched base or began at other densities. */
const SEEDS = Array.from({ length: 35 }, (_, i) => 155 + i);
const PARTS = Array.from({ length: 31 }, (_, k) => k / 30);
const PLACES = Array.from({ length: 24 }, (_, i) => (i + 0.5) / 24);

/** Anything a hand could set, the same for the same numbers */
function drawn(
  simulation: Simulation,
  seed: number,
  round: number,
  from: Settings,
  names: readonly Parameter[],
): Settings {
  let settings = from;
  names.forEach((name, i) => {
    const share = chance(seed, i, round);
    const { choices } = entryOf(simulation, name);
    const value = Array.isArray(choices)
      ? choices[Math.floor(share * choices.length)]
      : choices
        ? share < 0.2
        : scaleOf(simulation, name, settings, DEFAULTS).valueAt(share);
    settings = { ...settings, [name]: value } as Settings;
  });
  return allowed(simulation, settings, DEFAULTS);
}

/** What glides: some of it changes, and some of it again on the way */
const GLIDING: Readonly<Record<Simulation, readonly Parameter[]>> = {
  crystal: ["U", "T", "tau0", "light", "hnu", "lamp"],
  junction: ["U", "T", "tau0", "light", "hnu", "lamp"],
  bipolar: ["UBE", "UCE", "T", "tau0", "WB"],
  mosfet: ["UGS", "UDS", "UBS", "T"],
};

/** What changes by itself with the time, V and shares of the width: no two frames may differ by much. */
function shownBy(state: State): Record<string, number> {
  const { Uj, Uth } = state.values;
  const edges =
    state.simulation === "mosfet"
      ? []
      : placesOf(state).regions.map(({ u0 }, i) => [`edge ${i}`, u0]);
  const junctions =
    state.simulation === "bipolar"
      ? { UjBE: state.UjBE, UjBC: state.UjBC }
      : {};
  return {
    ...(Uj !== undefined && { Uj }),
    ...(Uth !== undefined && { Uth }),
    ...junctions,
    ...Object.fromEntries(edges),
  };
}

function densitiesOf(state: State): readonly number[] {
  if (state.simulation === "mosfet" || !("profile" in state)) return [];
  const { xOf } = placesOf(state);
  const { n, p } = state.profile(PLACES.map(xOf));
  return [...n, ...p];
}

/** Largest distance between two pictures of the densities; below 100 cm⁻³ nobody sees any. */
function decades(one: State, other: State) {
  const [a, b] = [one, other].map(densitiesOf);
  const lnOf = (density: number) => Math.log10(Math.max(density, 100));
  return Math.max(0, ...a.map((n, i) => Math.abs(lnOf(n) - lnOf(b[i]))));
}

function expectRules(simulation: Simulation, change: Change, what: string) {
  const { duration, end, storage } = change;
  const start = change.at(0);
  const way = PARTS.map((part) => change.at(part * duration));
  const shown = way.map(shownBy);

  way.forEach((state, k) => {
    const at = `${what}, at ${k}/30`;
    const isWrong = (value: number) => !Number.isFinite(value);
    const wrong = Object.entries(state.values).filter(([, one]) =>
      isWrong(one),
    );
    expect(wrong, at).toEqual([]);
    const isDensity = (value: number) => Number.isFinite(value) && value >= 0;
    expect(densitiesOf(state).every(isDensity), at).toBe(true);
    if (simulation === "bipolar") expect(state.case, at).not.toBe("punch");
  });

  // It begins at what was shown and arrives by itself. Light acts at once, and so does the source of a stored charge.
  const [from, to] = [start, end].map(
    ({ settings }) => settings as unknown as Record<string, unknown>,
  );
  const isAtOnce = LIGHT.some((name) => from[name] !== to[name]);
  const [early, late] = [1e-9, 1 - 1e-9].map((part) =>
    change.at(part * duration),
  );
  const [first, last] = [early, late].map(shownBy);
  if (!isAtOnce) expect(decades(start, early), what).toBeLessThan(0.3);
  expect(decades(late, end), what).toBeLessThan(0.1);
  for (const [name, value] of Object.entries(shownBy(start)))
    if (!isAtOnce && storage === undefined)
      expect(Math.abs(first[name] - value), `${name} ${what}`).toBeLessThan(
        0.05,
      );
  for (const [name, value] of Object.entries(shownBy(end)))
    expect(Math.abs(last[name] - value), `${name} ${what}`).toBeLessThan(0.01);

  // Nothing jumps but what the stored charge has held up, and nothing goes further than its steady states.
  if (storage !== undefined) return;
  const glide = glideOf(start.settings as never, end.settings as never, 1);
  const steady = PARTS.map((part) =>
    shownBy(solved(simulation, glide.at(6 * part), DEFAULTS)),
  );
  for (const name of Object.keys(shown[0])) {
    const range = [...steady, shown[0]].map((state) => state[name]);
    const [least, most] = [Math.min(...range), Math.max(...range)];
    const room = 0.08 + 0.15 * (most - least);
    for (const state of shown) {
      expect(state[name], `${name} ${what}`).toBeGreaterThan(least - room);
      expect(state[name], `${name} ${what}`).toBeLessThan(most + room);
    }
    const steps = (states: readonly Record<string, number>[]) =>
      states
        .slice(1)
        .map((state, k) => Math.abs(state[name] - states[k][name]));
    expect(Math.max(...steps(shown)), `${name} ${what}`).toBeLessThan(
      0.05 + 0.1 * (most - least) + 1.5 * Math.max(...steps(steady)),
    );
  }
}

describe.each(SIMULATIONS)("any change of the %s", (simulation) => {
  const parameters = parametersOf(simulation) as readonly Parameter[];
  const some = (seed: number, round: number, share: number) => {
    const names = GLIDING[simulation];
    const [least] = [Math.floor(chance(seed, 99, round) * names.length)];
    return names.filter(
      (_, i) => i === least || chance(seed, i, round) < share,
    );
  };

  it(
    "begins at what is shown, goes evenly and ends in the steady state, also from the middle of another",
    { timeout: 30_000 },
    () => {
      for (const seed of SEEDS) {
        const initial = INITIAL[simulation] as Settings;
        const before = drawn(simulation, seed, 1, initial, parameters);
        const to = drawn(simulation, seed, 3, before, some(seed, 2, 0.35));
        const then = drawn(simulation, seed, 5, to, some(seed, 4, 0));
        const settings = [before, to, then] as SettingsOf[Simulation][];
        if (settings.some((one) => limitOf(simulation, one, DEFAULTS)))
          continue;

        const tempo = TEMPO[simulation];
        const from = atRest(solved(simulation, settings[0], DEFAULTS));
        const { begins, change } = changeOf(from, 0, to, DEFAULTS, tempo);
        if (begins !== "process" || change.tau === 0) continue;
        expectRules(simulation, change, `change ${seed}`);

        const middle = chance(seed, 98, 4) ** 2 * change.duration;
        const next = changeOf(change, middle, then, DEFAULTS, tempo);
        if (next.begins !== "process" || next.change.tau === 0) continue;
        expectRules(simulation, next.change, `change ${seed}, again`);
      }
    },
  );
});
