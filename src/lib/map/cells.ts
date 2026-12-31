import type { Constants } from "~/lib/constants";
import type { Device } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import { effectIn } from "~/lib/effect";
import { hasSameValues, type Settings } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { EFFECTS } from "~/lib/texts/effects";

import { axesOf, type Pair, settingsAt } from "./axes";

/** Odd: the middle cell shows exactly 0 V. */
export const COLUMNS = 51;
export const ROWS = 33;

/** Instead of a case where the model has no result or a limit holds */
export const NOT_SIMULATED = "notSimulated";

/** The cases row by row, from the lower left */
export type Cells = readonly string[];

/** All that decides what a map shows */
export interface Job {
  simulation: Simulation;
  pair: Pair;
  settings: Settings;
  constants: Constants;
}

/** The same wherever the state stands on its map: the values along the axes do not count. */
export const jobOf = (
  simulation: Simulation,
  pair: Pair,
  settings: Settings,
  constants: Constants,
): Job => {
  const axes = axesOf(simulation, pair, settings, constants);
  return {
    simulation,
    pair,
    settings: settingsAt(axes, settings, [0.5, 0.5]),
    constants,
  };
};

export const isSameJob = (one: Job, other: Job) =>
  one.pair === other.pair &&
  one.constants === other.constants &&
  hasSameValues(one.settings, other.settings);

/** What the cells of a map show, by the same rules as the effect of a device */
export function caseIn({ simulation, pair, settings, constants }: Job) {
  const axes = axesOf(simulation, pair, settings, constants);
  const device = DEVICES[simulation] as Device<Simulation>;
  return (column: number, row: number): string => {
    const middle = [(column + 0.5) / COLUMNS, (row + 0.5) / ROWS] as const;
    const state = device.solve(settingsAt(axes, settings, middle), constants);
    if (device.limits(state).length) return NOT_SIMULATED;
    const effect = effectIn(state);
    const titleOf = (name: string) => EFFECTS[simulation][name].title.en;
    // An effect with only a text of its own has the name of its case.
    return titleOf(effect) === titleOf(state.case) ? state.case : effect;
  };
}

/** Between the changes of a dragged slider nothing is computed. */
const REST = 30;
/** Leaves most of a frame to the rest of the app */
const SLICE = 6;

/** Computes the cells piece by piece, so that frames come in between; returns what stops it. */
export function computeCells(job: Job, done: (cells: Cells) => void) {
  const caseAt = caseIn(job);
  const cells: string[] = [];
  const goOn = () => {
    const end = performance.now() + SLICE;
    while (cells.length < COLUMNS * ROWS) {
      const { length } = cells;
      cells.push(caseAt(length % COLUMNS, Math.floor(length / COLUMNS)));
      if (performance.now() > end) {
        timer = setTimeout(goOn);
        return;
      }
    }
    done(cells);
  };
  let timer = setTimeout(goOn, REST);
  return () => clearTimeout(timer);
}
