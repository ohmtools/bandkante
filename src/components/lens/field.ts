import {
  areaTo,
  curve,
  segments,
  sharp,
  type Way,
} from "~/components/canvas/lines";
import type { Dash } from "~/components/canvas/dashes";
import type { Paper, Token } from "~/components/canvas/paper";
import { trimmed } from "~/lib/numbers";
import type { Places } from "~/lib/places";

import { drawHead } from "../device/frame";
import { numberAt, threeRows, titleRow, wayOver } from "./rows";
import {
  createSheet,
  drawEdges,
  edgesOf,
  extentOf,
  scaleOver,
  type Span,
} from "./sheet";
import {
  type LayeredState,
  layersOf,
  sampled,
  type Sampled,
  type View,
} from "./view";

type Block = Places["blocks"][number];

/** Narrower a box of charge would not be seen, px. */
const NARROWEST = 1.5;

/** A narrow one stays at the junction, where the field is greatest, and grows away from it. */
function sidesOf({ u0, u1, fieldFrom, fieldTo }: Block, width: number) {
  const [left, right] = [u0 * width, u1 * width];
  if (right - left >= NARROWEST) return [left, right];
  return Math.abs(fieldTo) > Math.abs(fieldFrom)
    ? [right - NARROWEST, right]
    : [left, left + NARROWEST];
}

/** Straight across each block, so that its peak is exactly the greatest field */
function fieldLine({ u, E, places: { blocks } }: Sampled) {
  const points = Array.from(u, (u, i) => ({ u, E: E[i] })).filter(({ u }) =>
    blocks.every(({ u0, u1 }) => u < u0 || u > u1),
  );
  for (const { u0, u1, fieldFrom, fieldTo } of blocks)
    points.push({ u: u0, E: fieldFrom }, { u: u1, E: fieldTo });
  points.sort((a, b) => a.u - b.u);
  return {
    u: Float64Array.from(points, ({ u }) => u),
    E: Float64Array.from(points, ({ E }) => E),
  };
}

const largestOf = (lines: readonly ArrayLike<number>[]) => {
  const { from, to } = extentOf(lines);
  return Math.max(-from, to);
};

/** 0 in the middle; the largest value of all stands 4 px before the edge. */
function rowOf(row: Span, lines: readonly ArrayLike<number>[]) {
  const largest = largestOf(lines);
  const full = largest || 1;
  const { y } = scaleOver(-full, full, {
    top: row.top + 4,
    bottom: row.bottom - 4,
  });
  return { row, largest, y };
}

/** Charge, field and potential over the place */
export function drawField(paper: Paper, view: View<LayeredState>) {
  const { state, head } = view;
  const { width, context, ink } = paper;
  const sheet = createSheet(paper, view);
  const now = sampled(state);
  drawEdges(paper, edgesOf(now.places));
  drawHead(paper, head);

  const all = layersOf(view, (state) => {
    const profile = sampled(state);
    return { ...profile, field: fieldLine(profile) };
  });
  const [first, second, third] = threeRows(sheet);
  const charge = rowOf(
    first,
    all.map(({ places }) => places.blocks.map(({ rho }) => rho)),
  );
  const field = rowOf(
    second,
    all.map(({ field }) => field.E),
  );
  const potential = rowOf(
    third,
    all.map(({ phi }) => phi),
  );
  segments(
    paper,
    [charge, field, potential].map(
      ({ y }) => [0, sharp(y(0)), width, sharp(y(0))] as const,
    ),
    { colour: ink("border") },
  );

  /** Open at the 0 line */
  const outlineOf = (block: Block): Way => {
    const [left, right] = sidesOf(block, width);
    const [zero, y] = [charge.y(0), charge.y(block.rho)];
    return { x: [left, left, right, right], y: [zero, y, y, zero] };
  };
  const across = (u: Float64Array) => u.map((u) => u * width);
  const drawn = all.map(
    ({ colour, dash, thick, places, field: line, u, phi }) => ({
      colour,
      dash,
      thick,
      outlines: places.blocks.map(outlineOf),
      field: wayOver(across(line.u), line.E, field.y),
      potential: wayOver(across(u), phi, potential.y),
    }),
  );
  for (const [title, row, lines] of [
    ["axis.charge", first, drawn.flatMap(({ outlines }) => outlines)],
    ["axis.fieldRow", second, drawn.map(({ field }) => field)],
    ["axis.potential", third, drawn.map(({ potential }) => potential)],
  ] as const)
    titleRow(sheet, title, row, lines);
  sheet.titleBelow("axis.position");
  // On phones they would hide the field at the emitter.
  sheet.writeTitles();

  const outline = (way: Way, colour: Token, dash?: Dash) =>
    curve(paper, way, { colour: ink(colour), width: 1.5, dash });
  for (const block of now.places.blocks) {
    const kind = block.rho > 0 ? "kind-pr" : "kind-ue";
    const [left, right] = sidesOf(block, width);
    const [zero, y] = [charge.y(0), charge.y(block.rho)];
    context.fillStyle = ink(kind);
    context.fillRect(left, Math.min(y, zero), right - left, Math.abs(y - zero));
    outline(outlineOf(block), `${kind}-border`);
  }
  // Over the fills: a wide box would hide a narrow one.
  for (const { colour, dash, outlines } of drawn)
    if (colour) for (const way of outlines) outline(way, colour, dash);

  for (const { colour, dash, thick, field: way } of drawn) {
    if (!colour) areaTo(paper, way, field.y(0), ink("kind-tu-border", 0.15));
    curve(paper, way, {
      colour: ink(colour ?? "kind-tu-border"),
      width: thick,
      dash,
    });
  }
  for (const { colour, dash, thick, potential: way } of drawn)
    curve(paper, way, {
      colour: ink(colour ?? "foreground"),
      width: thick,
      dash,
    });

  for (const [{ row, largest, y }, unit] of [
    [charge, 1],
    [field, 1000],
    [potential, 1],
  ] as const) {
    const height = row.bottom - row.top;
    if (largest) {
      const text = trimmed(largest / unit, 2);
      numberAt(sheet, `+${text}`, [row.top + 14]);
      if (height >= 32) numberAt(sheet, `−${text}`, [row.bottom - 6]);
    }
    if (height >= 58) numberAt(sheet, "0", [y(0) - 3]);
  }
}
