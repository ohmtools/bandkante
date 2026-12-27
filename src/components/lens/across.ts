import { curve, segments, type Way } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { decades, ticks } from "~/components/canvas/ticks";
import type { MosfetState } from "~/lib/mosfet/state";
import { powerOfTen, trimmed } from "~/lib/numbers";

import { wayOver } from "./rows";
import {
  createSheet,
  drawGrid,
  extentOf,
  scaleOver,
  type Span,
  widened,
} from "./sheet";
import type { View } from "./view";

const STEPS = 120;
/** Nearer to each other substrate and channel have one Fermi level, eV. */
const ONE_LEVEL = 1e-3;
/** Right edges of gate and oxide, shares of the width */
const GATE = 0.1;
const OXIDE = 0.18;

/** From the oxide down to its own depth, and on to `deepest` as it is there */
function sampledDown({ across }: MosfetState, deepest: number) {
  const y = Float64Array.from(
    { length: STEPS + 2 },
    (_, i) => (Math.min(i, STEPS) / STEPS) * across.depth,
  );
  const values = across.at(y);
  y[STEPS + 1] = deepest;
  return { y, ...values };
}

/** Share of the height for the bands; the densities have the rest. */
const UPPER = 0.56;
/** Height of the title over the densities, px */
const TITLE_ROOM = 18;
/** Between the title of the depth and the edge, where the densities have few numbers, px */
const NUMBERS_ROOM = 36;
/** cm⁻³; less is nothing, and would only press the rest together. */
const LEAST_DENSITY = 1;

const stepOf = (span: number) => (span > 12 ? 6 : span > 6 ? 3 : 1);

/** Gate, oxide and substrate at the cut: the bands, below them the densities */
export function drawAcross(paper: Paper, view: View<MosfetState>) {
  const { state, shadows } = view;
  const { width, height, context, ink } = paper;
  const { WF, WFn, WFGate, Uox } = state.across;
  const sheet = createSheet(paper, view);
  const [gate, start] = [GATE * width, OXIDE * width];
  const text = start + 6;
  const upper = UPPER * height;
  const lower: Span = { top: upper + 8, bottom: height - 6 };

  // Over its own depth every depletion zone would look equally wide.
  const deepest = Math.max(
    ...[state, ...shadows.map(({ state }) => state)].map(
      ({ across }) => across.depth,
    ),
  );
  const now = sampledDown(state, deepest);
  const others = shadows.map(({ colour, state }) => ({
    ...sampledDown(state, deepest),
    colour,
  }));
  const wayOf = (
    { y }: { y: Float64Array },
    values: Float64Array,
    height: (value: number) => number,
  ): Way =>
    wayOver(
      y.map((y) => start + (y / deepest) * (width - start)),
      values,
      height,
    );

  const logs = [now.n, now.p].map((line) =>
    line.map((one) => Math.log10(Math.max(LEAST_DENSITY, one))),
  );
  const span = widened(extentOf(logs), 0.05);
  const isLow = lower.bottom - lower.top < 2 * TITLE_ROOM;
  const density = scaleOver(span.from, span.to, {
    top: lower.top + (isLow ? 3 : TITLE_ROOM),
    bottom: lower.bottom - 3,
  });
  const exponents = decades(span.from, span.to, stepOf(span.to - span.from), {
    length: density.bottom - density.top,
    least: 12,
  });
  const densities = logs.map((line) => wayOf(now, line, density.y));
  const lowest = Math.max(...logs.map((line) => density.y(line.at(-1)!)));

  sheet.title("axis.energySubstrate", {
    x: text,
    y: 14,
    room: width - 64 - text,
  });
  sheet.title("axis.densitiesLog", {
    x: text,
    y: lower.top + (isLow ? 10 : 14),
    room: width - 6 - text,
  });
  sheet.title("axis.depth", {
    x: width - 6 - (exponents.length < 3 ? NUMBERS_ROOM : 0),
    y: height - (isLow ? 8 : 10),
    align: "right",
    else: { y: lowest - 5, lines: densities },
  });

  const atGate = now.WL[0] - Uox;
  const energies = widened(
    extentOf([
      [WF, WFn, WFGate, atGate],
      ...[now, ...others].flatMap(({ WL, WV }) => [WL, WV]),
    ]),
    0.12,
  );
  const area: Span = { top: 24, bottom: upper - 8 };
  const energy = scaleOver(energies.from, energies.to, area);
  const marks = ticks(energies.from, energies.to, {
    length: area.bottom - area.top,
  });
  drawGrid(paper, marks.map(energy.y));

  const frame = (x: number, y: number, wide: number, high: number) => {
    context.strokeStyle = ink("border");
    context.lineWidth = 1;
    context.setLineDash([]);
    context.strokeRect(x + 0.5, y + 0.5, wide - 1, high - 1);
  };
  // The gate is not opaque: the grid would show through it.
  context.clearRect(0, 0, gate, upper);
  context.fillStyle = ink("ring", 0.35);
  context.fillRect(0, 0, gate, upper);
  context.fillStyle = ink("card");
  context.fillRect(gate, 0, start - gate, upper);
  frame(gate, 0, start - gate, upper);

  const level = (x0: number, x1: number, W: number) =>
    segments(paper, [[x0, energy.y(W), x1, energy.y(W)]], {
      colour: ink("kind-s-border"),
      width: 2,
      dash: [6, 4],
    });
  level(4, gate - 4, WFGate);
  level(start, width, WF);
  if (Math.abs(WFn - WF) > ONE_LEVEL) level(start, width, WFn);
  segments(paper, [[gate, energy.y(atGate), start, energy.y(now.WL[0])]], {
    colour: ink("foreground"),
  });
  for (const one of others)
    for (const W of [one.WL, one.WV])
      curve(paper, wayOf(one, W, energy.y), {
        colour: ink(one.colour),
        width: 1.5,
      });
  const bands = [now.WL, now.WV].map((W) => wayOf(now, W, energy.y));
  for (const band of bands) curve(paper, band, { colour: ink("foreground") });

  frame(start, lower.top, width - start, lower.bottom - lower.top);
  for (const [i, colour] of (
    ["kind-ue-border", "kind-pr-border"] as const
  ).entries())
    curve(paper, densities[i], {
      colour: ink(colour),
      width: 1.5,
    });

  for (const [text, W, by] of [
    ["W_L", now.WL, -6],
    ["W_V", now.WV, 16],
  ] as const)
    sheet.name(text, {
      style: "symbol",
      at: [{ x: width - 60, y: energy.y(W.at(-1)!) + by }],
    });
  sheet.numbers(
    marks.map((W) => ({ text: trimmed(W, 2), y: energy.y(W) })),
    {
      lines: [...bands, { x: [start, width], y: [WFn, WFn].map(energy.y) }],
      bottom: area.bottom,
    },
  );
  for (const exponent of exponents)
    sheet.name(powerOfTen(exponent), {
      style: "number",
      align: "right",
      // So low, a number that gives way to a curve takes the room of the other.
      lines: isLow ? [] : densities,
      at: [4, 0, -4, -7, 12]
        .map((by) => ({ x: width - 4, y: density.y(exponent) + by }))
        .filter(({ y }) => y <= lower.bottom - 2),
    });

  for (const [part, from, to] of [
    ["gate", 0, gate],
    ["oxide", gate, start],
  ] as const)
    sheet.name(sheet.say(part), {
      style: "name",
      align: "center",
      within: [from + 2, to - 2],
      at: [{ x: (from + to) / 2, y: height - 8 }],
    });
  if (upper >= 92) {
    const surface = sheet.say(`surface.${state.surface.state}`);
    sheet.name(`${sheet.say("substrate")} · ${surface}`, {
      style: "name",
      at: [{ x: text, y: upper - 6 }],
    });
  }
  sheet.writeTitles();
}
