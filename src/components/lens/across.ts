import { curve, segments } from "~/components/canvas/lines";
import type { Dash } from "~/components/canvas/dashes";
import type { Paper, Token } from "~/components/canvas/paper";
import { decades, ticks } from "~/components/canvas/ticks";
import type { MosfetState } from "~/lib/mosfet/state";
import { powerOfTen, trimmed } from "~/lib/numbers";
import { isOneLevel } from "~/lib/profile";

import { wayOver } from "./rows";
import {
  createSheet,
  drawGrid,
  extentOf,
  scaleOver,
  type Sheet,
  type Span,
  widened,
} from "./sheet";
import type { View } from "./view";

const STEPS = 120;
/** Right edges of gate and oxide, shares of the width */
const GATE = 0.1;
const OXIDE = 0.18;
/** Share of the height for the bands; the densities have the rest. */
const UPPER = 0.56;
/** Height of the title over the densities, px */
const TITLE_ROOM = 18;
/** Between the title of the depth and the edge, where the densities have few numbers, px */
const NUMBERS_ROOM = 36;
/** cm⁻³; less is nothing, and would only press the rest together. */
const LEAST_DENSITY = 1;

/** Where the two pictures lie: right edges of gate and oxide, lower edge of the bands, and the densities below it */
function layoutOf({ width, height }: Paper) {
  const upper = UPPER * height;
  const lower: Span = { top: upper + 8, bottom: height - 6 };
  const start = OXIDE * width;
  return {
    width,
    height,
    gate: GATE * width,
    start,
    text: start + 6,
    upper,
    lower,
    isLow: lower.bottom - lower.top < 2 * TITLE_ROOM,
  };
}

type Layout = ReturnType<typeof layoutOf>;

/** From the oxide down to its own depth, and on to `deepest` as it is there; x in px */
function sampledDown(
  { across }: MosfetState,
  deepest: number,
  { width, start }: Layout,
) {
  const y = Float64Array.from(
    { length: STEPS + 2 },
    (_, i) => (Math.min(i, STEPS) / STEPS) * across.depth,
  );
  const values = across.at(y);
  y[STEPS + 1] = deepest;
  return {
    x: y.map((y) => start + (y / deepest) * (width - start)),
    ...values,
  };
}

type Down = ReturnType<typeof sampledDown>;

const stepOf = (span: number) => (span > 12 ? 6 : span > 6 ? 3 : 1);

/** The densities as powers of ten in the lower picture */
function densitiesOf({ x, n, p }: Down, { lower, isLow }: Layout) {
  const logs = [n, p].map((line) =>
    line.map((one) => Math.log10(Math.max(LEAST_DENSITY, one))),
  );
  const { from, to } = widened(extentOf(logs), 0.05);
  const scale = scaleOver(from, to, {
    top: lower.top + (isLow ? 3 : TITLE_ROOM),
    bottom: lower.bottom - 3,
  });
  return {
    scale,
    lines: logs.map((line) => wayOver(x, line, scale.y)),
    exponents: decades(from, to, stepOf(to - from), {
      length: scale.bottom - scale.top,
      least: 12,
    }),
  };
}

type Densities = ReturnType<typeof densitiesOf>;

function setTitles(
  { title }: Sheet,
  { width, height, text, lower, isLow }: Layout,
  { lines, exponents }: Densities,
) {
  title("axis.energySubstrate", { x: text, y: 14, room: width - 64 - text });
  title("axis.densities", {
    x: text,
    y: lower.top + (isLow ? 10 : 14),
    room: width - 6 - text,
  });
  const lowest = Math.max(...lines.map(({ y }) => y[STEPS + 1]));
  title("axis.depth", {
    x: width - 6 - (exponents.length < 3 ? NUMBERS_ROOM : 0),
    y: height - (isLow ? 8 : 10),
    align: "right",
    else: { y: lowest - 5, lines },
  });
}

function frame({ context, ink }: Paper, x: number, wide: number, span: Span) {
  const { top, bottom } = span;
  context.strokeStyle = ink("border");
  context.lineWidth = 1;
  context.setLineDash([]);
  context.strokeRect(x + 0.5, top + 0.5, wide - 1, bottom - top - 1);
}

/** Behind the bands: the gate as a metal, the oxide as a gap */
function drawGateAndOxide(paper: Paper, { gate, start, upper }: Layout) {
  const { context, ink } = paper;
  // The gate is not opaque: the grid would show through it.
  context.clearRect(0, 0, gate, upper);
  context.fillStyle = ink("ring", 0.35);
  context.fillRect(0, 0, gate, upper);
  context.fillStyle = ink("card");
  context.fillRect(gate, 0, start - gate, upper);
  frame(paper, gate, start - gate, { top: 0, bottom: upper });
}

/** The upper picture. Returns what writes its names. */
function drawBands(
  sheet: Sheet,
  layout: Layout,
  { WF, WFn, WFGate, Uox }: MosfetState["across"],
  now: Down,
  others: readonly (Down & { colour: Token; dash: Dash })[],
) {
  const { paper } = sheet;
  const { ink } = paper;
  const { width, gate, start, upper } = layout;
  const atGate = now.WL[0] - Uox;
  const { from, to } = widened(
    extentOf([
      [WF, WFn, WFGate, atGate],
      ...[now, ...others].flatMap(({ WL, WV }) => [WL, WV]),
    ]),
    0.12,
  );
  const area: Span = { top: 24, bottom: upper - 8 };
  const { y } = scaleOver(from, to, area);
  const marks = ticks(from, to, { length: area.bottom - area.top });
  drawGrid(paper, marks.map(y));
  drawGateAndOxide(paper, layout);

  const level = (x0: number, x1: number, W: number) =>
    segments(paper, [[x0, y(W), x1, y(W)]], {
      colour: ink("kind-s-border"),
      width: 2,
      dash: [6, 4],
    });
  level(4, gate - 4, WFGate);
  level(start, width, WF);
  if (!isOneLevel(WFn, WF)) level(start, width, WFn);
  segments(paper, [[gate, y(atGate), start, y(now.WL[0])]], {
    colour: ink("foreground"),
  });
  for (const { x, WL, WV, colour, dash } of others)
    for (const W of [WL, WV])
      curve(paper, wayOver(x, W, y), { colour: ink(colour), width: 1.5, dash });
  const [WL, WV] = [now.WL, now.WV].map((W) => wayOver(now.x, W, y));
  for (const band of [WL, WV])
    curve(paper, band, { colour: ink("foreground") });

  return () => {
    for (const [text, band, by] of [
      ["W_L", WL, -6],
      ["W_V", WV, 16],
    ] as const)
      sheet.name(text, {
        style: "symbol",
        at: [{ x: width - 60, y: band.y[STEPS + 1] + by }],
      });
    sheet.numbers(
      marks.map((W) => ({ text: trimmed(W, 2), y: y(W) })),
      {
        lines: [WL, WV, { x: [start, width], y: [WFn, WFn].map(y) }],
        bottom: area.bottom,
      },
    );
  };
}

/** The lower picture. Returns what writes its numbers. */
function drawDensities(
  { paper, name }: Sheet,
  { width, start, lower, isLow }: Layout,
  { scale, lines, exponents }: Densities,
) {
  const { ink } = paper;
  frame(paper, start, width - start, lower);
  for (const [i, colour] of (
    ["kind-ue-border", "kind-pr-border"] as const
  ).entries())
    curve(paper, lines[i], { colour: ink(colour), width: 1.5 });

  return () => {
    for (const exponent of exponents)
      name(powerOfTen(exponent), {
        style: "number",
        align: "right",
        // So low, a number that gives way to a curve takes the room of the other.
        lines: isLow ? [] : lines,
        at: [4, 0, -4, -7, 12]
          .map((by) => ({ x: width - 4, y: scale.y(exponent) + by }))
          .filter(({ y }) => y <= lower.bottom - 2),
      });
  };
}

function nameParts(
  { name, say }: Sheet,
  { height, gate, start, text, upper }: Layout,
  { surface }: MosfetState,
) {
  for (const [part, from, to] of [
    ["gate", 0, gate],
    ["oxide", gate, start],
  ] as const)
    name(say(part), {
      style: "name",
      align: "center",
      within: [from + 2, to - 2],
      at: [{ x: (from + to) / 2, y: height - 8 }],
    });
  name(`${say("substrate")} · ${say(`surface.${surface.state}`)}`, {
    style: "name",
    // Low, the bands leave it no room: it stands between the two pictures.
    at: [{ x: text, y: upper < 92 ? upper + 4 : upper - 6 }],
  });
}

/** Gate, oxide and substrate at the cut: the bands, below them the densities */
export function drawAcross(paper: Paper, view: View<MosfetState>) {
  const { state, shadows } = view;
  const sheet = createSheet(paper, view);
  const layout = layoutOf(paper);
  // Over its own depth every depletion zone would look equally wide.
  const deepest = Math.max(
    ...[view, ...shadows].map(({ state }) => state.across.depth),
  );
  const now = sampledDown(state, deepest, layout);
  const others = shadows.map(({ colour, dash, state }) => ({
    ...sampledDown(state, deepest, layout),
    colour,
    dash,
  }));
  const densities = densitiesOf(now, layout);

  setTitles(sheet, layout, densities);
  const nameBands = drawBands(sheet, layout, state.across, now, others);
  const numberDensities = drawDensities(sheet, layout, densities);
  nameBands();
  numberDensities();
  nameParts(sheet, layout, state);
  sheet.writeTitles();
}
