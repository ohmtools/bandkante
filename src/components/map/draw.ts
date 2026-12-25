import { segments } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { write } from "~/components/canvas/text";
import { columnOf, rowOf } from "~/lib/map/areas";
import { type Cells, COLUMNS, ROWS } from "~/lib/map/cells";
import type { Simulation } from "~/lib/settings";

import { lookOf } from "./looks";
import type { Name } from "./names";

type Segment = [x0: number, y0: number, x1: number, y1: number];

/** Between the lines of what is not simulated */
const HATCH = 7;

/** On whole pixels of the screen: with gaps or overlaps between the cells one would see a mesh. */
export const edgesOf = (cells: number, pixels: number) =>
  Array.from({ length: cells + 1 }, (_, i) => Math.round((i * pixels) / cells));

function hatch(paper: Paper, cells: readonly Segment[]) {
  if (cells.length === 0) return;
  const { context, width, height, ink } = paper;
  const step = HATCH * Math.SQRT2;
  const lines = Array.from(
    { length: Math.ceil((width + height) / step) },
    (_, i): Segment => [i * step - height, height, i * step, 0],
  );
  context.save();
  context.beginPath();
  for (const [left, top, right, bottom] of cells)
    context.rect(left, top, right - left, bottom - top);
  context.clip();
  segments(paper, lines, { colour: ink("muted-foreground", 0.3) });
  context.restore();
}

export function drawCells(
  paper: Paper,
  { simulation, cells }: { simulation: Simulation; cells: Cells },
) {
  const { context, width, height, density, ink } = paper;
  const [xs, ys] = [
    edgesOf(COLUMNS, Math.round(width * density)),
    edgesOf(ROWS, Math.round(height * density)),
  ].map((edges) => edges.map((edge) => edge / density));
  const boxOf = (cell: number): Segment => {
    const [column, row] = [columnOf(cell), ROWS - 1 - rowOf(cell)];
    return [xs[column], ys[row], xs[column + 1], ys[row + 1]];
  };
  // A line of an odd number of pixels stands on the middle of one.
  const off = Math.round(density) % 2 ? 0.5 / density : 0;
  const notSimulated: Segment[] = [];
  const diagonals: Segment[] = [];
  const borders: Segment[] = [];
  cells.forEach((name, cell) => {
    const [left, top, right, bottom] = boxOf(cell);
    const look = lookOf(simulation, name);
    if (look) {
      context.fillStyle = ink(look.token, look.opacity);
      context.fillRect(left, top, right - left, bottom - top);
      if (look.isStriped) diagonals.push([left, bottom, right, top]);
    } else notSimulated.push([left, top, right, bottom]);
    if (columnOf(cell) + 1 < COLUMNS && cells[cell + 1] !== name)
      borders.push([right + off, top, right + off, bottom]);
    if (rowOf(cell) + 1 < ROWS && cells[cell + COLUMNS] !== name)
      borders.push([left, top + off, right, top + off]);
  });
  hatch(paper, notSimulated);
  segments(paper, diagonals, { colour: ink("kind-pr-border", 0.5) });
  segments(paper, borders, { colour: ink("foreground", 0.35) });
}

export function drawNames(paper: Paper, names: readonly Name[]) {
  const { context } = paper;
  for (const { text, place } of names) {
    context.save();
    context.translate(place.x, place.y);
    if (place.isVertical) context.rotate(-Math.PI / 2);
    write(paper, text, {
      style: "name",
      colour: "foreground",
      halo: { ground: "background", opacity: 1 },
      align: "center",
      isMiddle: true,
      x: 0,
      y: 0,
    });
    context.restore();
  }
}
