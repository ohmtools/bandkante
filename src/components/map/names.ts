import { type Area, columnOf, rowOf } from "~/lib/map/areas";
import { COLUMNS, ROWS } from "~/lib/map/cells";

export interface Point {
  x: number;
  y: number;
}

/** Middle of a name in px from the upper left */
export interface Place extends Point {
  /** Read from below */
  isVertical: boolean;
}

export interface Name {
  text: string;
  place: Place;
  /** All that it could have, the best first */
  places: readonly Place[];
  width: number;
}

/** Areas with fewer cells have no name. */
export const LEAST = 6;
/** Around a name: its height, and what is free at both ends */
const HEIGHT = 14;
const ENDS = 4;
const RADIUS = 9;
/** A name that gives way goes so far from the point that it does not have to at once again. */
const AWAY = 24;
const HAIR = 1e-6;

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** Where a name lies wholly in the area: best with much room around it, then near to the middle */
function placesOf(
  { cells }: Area,
  width: number,
  map: { width: number; height: number },
  isVertical: boolean,
): Place[] {
  const inside = new Set(cells);
  const cell = { width: map.width / COLUMNS, height: map.height / ROWS };
  const xOf = (index: number) => (columnOf(index) + 0.5) * cell.width;
  const yOf = (index: number) =>
    map.height - (rowOf(index) + 0.5) * cell.height;
  const middle = { x: mean(cells.map(xOf)), y: mean(cells.map(yOf)) };

  /** Cells from here to the edge of the area in both directions, the fewer ones; −1 outside */
  const reach = (column: number, row: number, isUpright: boolean) => {
    const has = (step: number) => {
      const [x, y] = isUpright ? [column, row + step] : [column + step, row];
      return x >= 0 && x < COLUMNS && inside.has(y * COLUMNS + x);
    };
    let count = -1;
    while (has(count + 1) && has(-count - 1)) count++;
    return count;
  };
  const [along, across] = isVertical
    ? [cell.height, cell.width]
    : [cell.width, cell.height];
  /** Lines of cells that its height touches on either side of the middle one */
  const touched = Math.ceil(HEIGHT / 2 / across - 0.5 - HAIR);
  const lines = Array.from({ length: 2 * touched + 1 }, (_, i) => i - touched);

  const roomAt = (column: number, row: number) => {
    const atEnds = Math.min(
      ...lines.map((line) =>
        isVertical
          ? reach(column + line, row, true)
          : reach(column, row + line, false),
      ),
    );
    const beside = reach(column, row, !isVertical);
    return {
      atEnds: (atEnds + 0.5) * along - width / 2 - ENDS,
      beside: (beside + 0.5) * across - HEIGHT / 2,
    };
  };

  return [...cells]
    .sort((one, other) => one - other)
    .map((index) => {
      const { atEnds, beside } = roomAt(columnOf(index), rowOf(index));
      const [x, y] = [xOf(index), yOf(index)];
      const room = atEnds < -HAIR ? -1 : Math.min(atEnds, beside);
      const off = Math.hypot(x - middle.x, y - middle.y);
      return { place: { x, y, isVertical }, room, off };
    })
    .filter(({ room }) => room >= 0)
    .sort((one, other) => {
      if (Math.abs(one.room - other.room) > HAIR) return other.room - one.room;
      return Math.abs(one.off - other.off) > HAIR ? one.off - other.off : 0;
    })
    .map(({ place }) => place);
}

/** One name for each area that has room for it */
export function namesOf(
  areas: readonly Area[],
  textOf: (area: Area) => { text: string; width: number },
  map: { width: number; height: number },
): Name[] {
  return areas.flatMap((area) => {
    const { text, width } = textOf(area);
    const places = [false, true].flatMap((isVertical) =>
      placesOf(area, width, map, isVertical),
    );
    return places.length ? [{ text, width, places, place: places[0] }] : [];
  });
}

/** From the edge of the point to that of a name there; below 0 it covers the name. */
function distance({ x, y, isVertical }: Place, width: number, point: Point) {
  const [halfWidth, halfHeight] = isVertical
    ? [HEIGHT / 2, width / 2]
    : [width / 2, HEIGHT / 2];
  return (
    Math.hypot(
      Math.max(0, Math.abs(x - point.x) - halfWidth),
      Math.max(0, Math.abs(y - point.y) - halfHeight),
    ) - RADIUS
  );
}

/** A name stands still until the point covers it, then it goes to another place of its area, if there is one. */
export function beside(names: readonly Name[], point: Point): readonly Name[] {
  const isFree = ({ place, width }: Name) => distance(place, width, point) >= 0;
  if (names.every(isFree)) return names;
  return names.map((name) => {
    if (isFree(name)) return name;
    const { places, width, place } = name;
    const from = (least: number) =>
      places.find((place) => distance(place, width, point) >= least);
    return { ...name, place: from(AWAY) ?? from(0) ?? place };
  });
}
