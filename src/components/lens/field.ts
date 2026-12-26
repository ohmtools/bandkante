import { areaTo, curve, segments, sharp } from "~/components/canvas/lines";
import type { Paper, Token } from "~/components/canvas/paper";
import { trimmed } from "~/lib/numbers";
import type { Places } from "~/lib/places";

import { numberAt, threeRows, titleRow, wayOver } from "./rows";
import {
  createSheet,
  drawEdges,
  drawHead,
  edgesOf,
  extentOf,
  scaleOver,
  type Span,
} from "./sheet";
import { type LayeredState, sampled, type Sampled, type View } from "./view";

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
  const { state, shadows, head } = view;
  const { width, context, ink } = paper;
  const sheet = createSheet(paper, view);
  const now = sampled(state);
  drawEdges(paper, edgesOf(now.places));
  drawHead(paper, head);

  const all = [
    ...shadows.map(({ colour, state }) => ({
      colour,
      thick: 1.5,
      ...sampled(state),
    })),
    { colour: null, thick: 2, ...now },
  ].map((one) => ({ ...one, field: fieldLine(one) }));
  const [first, second, third] = threeRows(sheet);
  titleRow(sheet, "axis.charge", first);
  titleRow(sheet, "axis.fieldRow", second);
  titleRow(sheet, "axis.potential", third);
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
  sheet.titleBelow("axis.position");
  // On phones they would hide the field at the emitter.
  sheet.writeTitles();

  /** Open at the 0 line */
  const outline = (block: Block, colour: Token) => {
    const [left, right] = sidesOf(block, width);
    const [zero, y] = [charge.y(0), charge.y(block.rho)];
    curve(
      paper,
      { x: [left, left, right, right], y: [zero, y, y, zero] },
      { colour: ink(colour), width: 1.5 },
    );
  };
  for (const block of now.places.blocks) {
    const kind = block.rho > 0 ? "kind-pr" : "kind-ue";
    const [left, right] = sidesOf(block, width);
    const [zero, y] = [charge.y(0), charge.y(block.rho)];
    context.fillStyle = ink(kind);
    context.fillRect(left, Math.min(y, zero), right - left, Math.abs(y - zero));
    outline(block, `${kind}-border`);
  }
  // Over the fills: a wide box would hide a narrow one.
  for (const { colour, places } of all)
    if (colour) for (const block of places.blocks) outline(block, colour);

  const across = (u: Float64Array) => u.map((u) => u * width);
  for (const { colour, thick, field: line } of all) {
    const way = wayOver(across(line.u), line.E, field.y);
    if (!colour) areaTo(paper, way, field.y(0), ink("kind-tu-border", 0.15));
    curve(paper, way, {
      colour: ink(colour ?? "kind-tu-border"),
      width: thick,
    });
  }
  for (const { colour, thick, u, phi } of all)
    curve(paper, wayOver(across(u), phi, potential.y), {
      colour: ink(colour ?? "foreground"),
      width: thick,
    });

  for (const [{ row, largest, y }, unit] of [
    [charge, 1],
    [field, 1000],
    [potential, 1],
  ] as const) {
    const height = row.bottom - row.top;
    if (largest) {
      const text = trimmed(largest / unit, 2);
      numberAt(sheet, `+${text}`, row.top + 14);
      if (height >= 32) numberAt(sheet, `−${text}`, row.bottom - 6);
    }
    if (height >= 58) numberAt(sheet, "0", y(0) - 3);
  }
}
