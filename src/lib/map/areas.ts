import { type Cells, COLUMNS, ROWS } from "./cells";

/** Cells with the same case that share edges */
export interface Area {
  case: string;
  /** Their indices in the map */
  cells: readonly number[];
}

export const columnOf = (cell: number) => cell % COLUMNS;
export const rowOf = (cell: number) => Math.floor(cell / COLUMNS);

const beside = (cell: number) =>
  [
    columnOf(cell) > 0 && cell - 1,
    columnOf(cell) < COLUMNS - 1 && cell + 1,
    rowOf(cell) > 0 && cell - COLUMNS,
    rowOf(cell) < ROWS - 1 && cell + COLUMNS,
  ].filter((other) => other !== false);

/** From the largest one on; what has fewer cells than `least` is left out. */
export function areasOf(map: Cells, least: number): Area[] {
  const isTaken = new Set<number>();
  const areas: Area[] = [];
  map.forEach((name, start) => {
    if (isTaken.has(start)) return;
    isTaken.add(start);
    const cells = [start];
    // It grows while it is gone through.
    for (const cell of cells)
      for (const other of beside(cell)) {
        if (isTaken.has(other) || map[other] !== name) continue;
        isTaken.add(other);
        cells.push(other);
      }
    if (cells.length >= least) areas.push({ case: name, cells });
  });
  return areas.sort((one, other) => other.cells.length - one.cells.length);
}
