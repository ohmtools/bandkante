import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { areasOf } from "~/lib/map/areas";
import { type AxisName, PAIRS } from "~/lib/map/axes";
import {
  caseIn,
  type Cells,
  COLUMNS,
  jobOf,
  NOT_SIMULATED,
  ROWS,
} from "~/lib/map/cells";
import { type Patch, settingsWith } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { say } from "~/lib/texts";
import { EFFECTS } from "~/lib/texts/effects";

import { expectClose, reference } from "../../../test/reference";
import { beside, LEAST, namesOf, type Point } from "./names";

const SIZE = { width: 357, height: 297 };
const CHARACTER = 7;

const cellsWith = (
  simulation: Simulation,
  axes: readonly AxisName[],
  given: Patch,
): Cells => {
  const pair = PAIRS[simulation].find((pair) => String(pair) === String(axes))!;
  const settings = settingsWith(simulation, given);
  const caseAt = caseIn(jobOf(simulation, pair, settings, DEFAULTS));
  return Array.from({ length: COLUMNS * ROWS }, (_, i) =>
    caseAt(i % COLUMNS, Math.floor(i / COLUMNS)),
  );
};

const namesIn = (cells: Cells, titleOf: (name: string) => string) =>
  namesOf(
    areasOf(cells, LEAST),
    (area) => {
      const text = titleOf(area.case);
      return { text, width: CHARACTER * text.length };
    },
    SIZE,
  );

describe("the names in the map stand where the reference has them", () => {
  type Expected = (Point & { name: string; vertical?: true })[];
  type InMap = {
    sim: Simulation;
    axes: AxisName[];
    point?: [x: number, y: number];
  };
  const { cases } = reference<Patch, Expected, InMap>("pictures-map-names");

  it.each(cases.filter(({ axes }) => axes))(
    "$name",
    ({ sim, axes, given, point, expected, tolerance }) => {
      const titleOf = (name: string) =>
        name === NOT_SIMULATED
          ? say("de", "mapForbidden")
          : EFFECTS[sim][name].title.de;
      const names = namesIn(cellsWith(sim, axes, given), titleOf);
      const shown = point ? beside(names, { x: point[0], y: point[1] }) : names;
      expectClose(
        shown.map(({ text, place }) => ({
          name: text,
          x: place.x,
          y: place.y,
          vertical: place.isVertical,
        })),
        expected.map((name) => ({ vertical: false, ...name })),
        0,
        tolerance,
      );
      expect(shown).toHaveLength(expected.length);
    },
  );
});

/** Everything "a" but some cells */
const mapWith = (isOther: (column: number, row: number) => boolean) =>
  Array.from({ length: COLUMNS * ROWS }, (_, i) =>
    isOther(i % COLUMNS, Math.floor(i / COLUMNS)) ? "b" : "a",
  );

describe("the name of an area", () => {
  it("stands once in each of two corners with the same case", () => {
    const names = namesIn(
      mapWith((column, row) => column + row < 14 || column + row > 68),
      (name) => (name === "a" ? "normal" : "corner"),
    );
    expect(names.map(({ text }) => text)).toEqual([
      "normal",
      "corner",
      "corner",
    ]);
  });

  it("stands upright in a narrow band, and nowhere without room", () => {
    const titleOf = () => "a long name";
    const inBand = (from: number, to: number) =>
      namesIn(
        mapWith((column) => column >= from && column <= to),
        titleOf,
      ).filter(({ place }) => Math.abs(place.x - 150.5) < 10);
    expect(inBand(20, 22).map(({ place }) => place.isVertical)).toEqual([true]);
    expect(inBand(21, 21)).toEqual([]);
  });

  const cells = cellsWith("junction", ["U", "ND"], {});
  const names = namesIn(cells, (name) => name);

  it("is never covered while its area has another place", () => {
    const { width, height } = SIZE;
    const covered = [];
    for (let i = 0; i <= 100; i++)
      for (let k = 0; k <= 20; k++) {
        const point = { x: (i / 100) * width, y: (k / 20) * height };
        const shown = beside(names, point);
        // Standing there again changes nothing: none is covered but where it cannot go away.
        const again = beside(shown, point);
        covered.push(
          ...again.filter((name, i) => name.place !== shown[i].place),
        );
      }
    expect(covered).toEqual([]);
  });

  it("gives way at most twice while the point is dragged across it", () => {
    const [{ place }] = names;
    let shown: ReturnType<typeof beside> = names;
    let moves = 0;
    for (let x = 0; x <= SIZE.width; x += 2) {
      const next = beside(shown, { x, y: place.y });
      if (next[0].place !== shown[0].place) moves++;
      shown = next;
    }
    expect(moves).toBeGreaterThan(0);
    expect(moves).toBeLessThanOrEqual(2);
  });
});
