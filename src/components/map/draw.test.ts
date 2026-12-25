import { expect, it } from "vitest";

import { recording } from "~/components/canvas/testing";
import { COLUMNS, NOT_SIMULATED, ROWS } from "~/lib/map/cells";

import { reference } from "../../../test/reference";
import { drawCells, edgesOf } from "./draw";

const { cases } = reference<{ n: number; pixels: number }, number[]>(
  "pictures-map-names",
);
it.each(cases.filter(({ name }) => name.startsWith("edges")))(
  "$name",
  ({ given: { n, pixels }, expected }) =>
    expect(edgesOf(n, pixels)).toEqual(expected),
);

it("edges of cells are whole and leave none without a pixel, whatever the size", () => {
  for (let pixels = 200; pixels <= 1200; pixels++)
    for (const cells of [COLUMNS, ROWS]) {
      const edges = edgesOf(cells, pixels);
      expect([edges[0], edges.at(-1)]).toEqual([0, pixels]);
      expect(edges.every(Number.isInteger)).toBe(true);
      expect(edges.every((edge, i) => i === 0 || edge > edges[i - 1])).toBe(
        true,
      );
    }
});

/** Lowest row avalanche, above it a cell that is not simulated, else reverse */
const cells = Array.from({ length: COLUMNS * ROWS }, (_, cell) => {
  if (cell < COLUMNS) return "avalanche";
  return cell === COLUMNS ? NOT_SIMULATED : "reverse";
});

it("draws each cell from below in the colour of its case, then hatches, diagonals and all borders at once", () => {
  const { paper, drawn } = recording(COLUMNS * 7, ROWS * 9);
  drawCells(paper, { simulation: "junction", cells });
  const { areas, lines } = drawn();
  expect(areas).toHaveLength(COLUMNS * ROWS - 1);
  expect(areas[0]).toMatchObject({
    colour: "kind-pr-border 30 %",
    box: [0, 288, 7, 297],
  });
  expect(areas.at(-1)).toMatchObject({
    colour: "kind-ue-border 45 %",
    box: [350, 0, 357, 9],
  });
  const [hatches, diagonals, borders] = lines;
  expect(lines).toHaveLength(3);
  expect(hatches.colour).toBe("muted-foreground 30 %");
  expect(diagonals.colour).toBe("kind-pr-border 50 %");
  expect(diagonals.ways).toHaveLength(COLUMNS);
  expect(diagonals.ways[0]).toEqual([
    [0, 297],
    [7, 288],
  ]);
  // Below the second row, and above and right of the one cell
  expect(borders).toMatchObject({ colour: "foreground 35 %", width: 1 });
  expect(borders.ways).toHaveLength(COLUMNS + 2);
});
