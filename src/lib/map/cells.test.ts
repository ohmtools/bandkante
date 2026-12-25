import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ChangedConstants,
  constantsWith,
  DEFAULTS,
} from "~/lib/constants";
import {
  parametersOf,
  type Patch,
  settingsWith,
  SIMULATIONS,
  type Values,
} from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import { reference } from "../../../test/reference";
import { type AxisName, axesOf, PAIRS, settingsAt } from "./axes";
import {
  caseIn,
  COLUMNS,
  computeCells,
  isSameJob,
  type Job,
  jobOf,
  NOT_SIMULATED,
  ROWS,
} from "./cells";

type InMap = {
  sim: Simulation;
  axes: [x: AxisName, y: AxisName];
  constants?: ChangedConstants;
};

const jobWith = ({ sim, axes, constants = {} }: InMap, given: Patch): Job => {
  const pair = PAIRS[sim].find((pair) => String(pair) === String(axes))!;
  return jobOf(sim, pair, settingsWith(sim, given), constantsWith(constants));
};

describe("whole maps", () => {
  const { cases, letters } = reference<Patch, { rows: string[] }, InMap>(
    "pictures-map",
  );
  const caseOf = (simulation: Simulation, letter: string) => {
    const name = (letters as Record<string, Record<string, string>>)[
      simulation
    ][letter];
    return name === "not simulated" ? NOT_SIMULATED : name;
  };

  it.each(cases)("$name", ({ given, expected, ...inMap }) => {
    const caseAt = caseIn(jobWith(inMap, given));
    const wrong = expected.rows.flatMap((letters, fromAbove) =>
      [...letters].flatMap((letter, column) => {
        const row = ROWS - 1 - fromAbove;
        if (letter === ".") return [];
        const [is, isExpected] = [
          caseAt(column, row),
          caseOf(inMap.sim, letter),
        ];
        return is === isExpected
          ? []
          : [`${column}, ${row}: ${is}, not ${isExpected}`];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

describe("cells", () => {
  type Expected =
    | { cell: [column: number, row: number]; case: string }
    | { row: number; neighbours: [string, string] }
    | { column: number; neighbours: [string, string] };
  const { cases } = reference<Patch, Expected, InMap>("pictures-map-cells");

  it.each(cases)("$name", ({ given, expected, ...inMap }) => {
    const job = jobWith(inMap, given);
    const caseAt = caseIn(job);
    if ("cell" in expected) {
      const [column, row] = expected.cell;
      expect(caseAt(column, row)).toBe(expected.case);
      const settings = settingsWith(inMap.sim, given);
      const shares = axesOf(inMap.sim, job.pair, settings, DEFAULTS).map(
        ({ scale, read }) => scale.shareOf(read(settings)),
      );
      expect(
        shares.map((share, i) => Math.floor(share * [COLUMNS, ROWS][i])),
      ).toEqual(expected.cell);
      return;
    }
    const line =
      "row" in expected
        ? Array.from({ length: COLUMNS }, (_, i) => caseAt(i, expected.row))
        : Array.from({ length: ROWS }, (_, i) => caseAt(expected.column, i));
    const neighbours = line
      .slice(1)
      .map((one, i) => [line[i], one].sort().join());
    expect(neighbours).toContain([...expected.neighbours].sort().join());
  });
});

describe("the job of a map", () => {
  const all = SIMULATIONS.flatMap((simulation) =>
    PAIRS[simulation].map((pair) => ({ simulation, pair })),
  );

  it.each(all)(
    "$simulation, $pair: the same wherever the point is, another with every other setting",
    ({ simulation, pair }) => {
      const settings = settingsWith(simulation, {});
      const job = jobOf(simulation, pair, settings, DEFAULTS);
      const axes = axesOf(simulation, pair, settings, DEFAULTS);
      for (const at of [
        [0, 0],
        [0.31, 0.77],
        [1, 0.02],
      ] as const) {
        const moved = settingsAt(axes, settings, at);
        expect(isSameJob(jobOf(simulation, pair, moved, DEFAULTS), job)).toBe(
          true,
        );
      }
      const along = pair.includes("UBC") ? ["UBE", "UCE"] : pair;
      const others = parametersOf(simulation).filter(
        (name) => !(along as string[]).includes(name),
      );
      for (const name of others) {
        const value = (settings as Values)[name];
        const other =
          typeof value === "number"
            ? 0.9 * value + 0.01
            : typeof value === "boolean"
              ? !value
              : "other";
        const changed = { ...settings, [name]: other };
        expect(
          isSameJob(
            jobOf(simulation, pair, changed as typeof settings, DEFAULTS),
            job,
          ),
          name,
        ).toBe(false);
      }
      expect(
        isSameJob(jobOf(simulation, pair, settings, constantsWith({})), job),
      ).toBe(false);
    },
  );
});

describe("computing a map", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const job = jobOf(
    "junction",
    PAIRS.junction[0],
    settingsWith("junction", {}),
    DEFAULTS,
  );

  it("comes in pieces and gives all cells at once at the end", () => {
    const done = vi.fn();
    // Each cell takes a millisecond.
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now++);
    computeCells(job, done);
    vi.advanceTimersByTime(29);
    expect(now).toBe(0);
    vi.advanceTimersToNextTimer();
    expect(now).toBeLessThan(12);
    vi.runAllTimers();
    expect(done).toHaveBeenCalledOnce();
    const caseAt = caseIn(job);
    const cells = done.mock.lastCall![0] as string[];
    expect(cells).toHaveLength(COLUMNS * ROWS);
    expect(cells[COLUMNS + 3]).toBe(caseAt(3, 1));
  });

  it("can be stopped at any time", () => {
    const done = vi.fn();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now++);
    const stop = computeCells(job, done);
    vi.advanceTimersByTime(31);
    stop();
    vi.runAllTimers();
    expect(done).not.toHaveBeenCalled();
  });
});
