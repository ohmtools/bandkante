import { areaTo, curve } from "~/components/canvas/lines";
import type { Paper, Token } from "~/components/canvas/paper";
import { clamp } from "~/lib/clamp";
import type { MosfetState } from "~/lib/mosfet/state";
import { trimmed } from "~/lib/numbers";
import { WELL } from "~/lib/places";
import type { TextKey } from "~/lib/texts";

import { placeInChannel, placeOfCut } from "../device/cut";
import { drawHead } from "../device/frame";
import { numberAt, threeRows, titleRow, wayOver } from "./rows";
import {
  createSheet,
  drawEdges,
  type Extent,
  extentOf,
  type Scale,
  scaleOver,
  type Sheet,
  type Span,
} from "./sheet";
import { type Layer, layersOf, type View } from "./view";

const STEPS = 144;
const shares = Float64Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
/** The bands go on into source and drain, over the whole width. */
const channelAndWells = shares.map(placeInChannel);

/** V: with less a flat channel would show how numbers are rounded. */
const LEAST_SPAN = 0.05;
/** V: what rounding leaves of 0 */
const NOISE = 1e-9;

/** Room for the title, which no curve of the row reaches; in a very low one half of it */
const TITLE = 17;
const inside = ({ top, bottom }: Span): Span => ({
  top: top + Math.min(TITLE, (bottom - top) / 2),
  bottom: bottom - 4,
});

interface Row extends Span {
  title: TextKey;
  /** Of the lines, px */
  x: Float64Array;
  /** One for each layer */
  lines: readonly Float64Array[];
  scaleOf(extent: Extent, span: Span): Scale;
  written(value: number): string;
  token: Token;
  isFilled?: boolean;
}

function aroundMiddle({ from, to }: Extent, span: Span) {
  const middle = (from + to) / 2;
  const half = 0.65 * Math.max(to - from, LEAST_SPAN);
  return scaleOver(middle - half, middle + half, span);
}

const twoDigits = (value: number) => trimmed(value, 2);
const inVolts = (value: number) =>
  twoDigits(Math.abs(value) < NOISE ? 0 : value);

/** Its curves, with the largest and the smallest value beside them at the right */
function drawRow(sheet: Sheet, row: Row, layers: readonly Layer[]) {
  const { paper } = sheet;
  const { x, lines, written, token, isFilled, top, bottom } = row;
  const { from, to } = extentOf(lines);
  const { y } = row.scaleOf({ from, to }, inside(row));
  const ways = lines.map((values) => wayOver(x, values, y));
  for (const [i, { colour, dash, thick }] of layers.entries()) {
    if (isFilled && !colour)
      areaTo(paper, ways[i], y(0), paper.ink(token, 0.2));
    curve(paper, ways[i], {
      colour: paper.ink(colour ?? token),
      width: thick,
      dash,
    });
  }
  /** Beside its height, above it or below it */
  const heights = (value: number) =>
    [4, -5, 14].map((by) => clamp(y(value) + by, top + 13, bottom - 6));
  const [atLargest, atSmallest] = [to, from].map(heights);
  numberAt(sheet, written(to), atLargest, ways);
  if (atSmallest[0] - atLargest[0] >= 12 && written(from) !== written(to))
    numberAt(sheet, written(from), atSmallest, ways);
}

/** Channel voltage and charge over the place in the channel, the band edge at the surface from source to drain */
export function drawAlong(paper: Paper, view: View<MosfetState>) {
  const { state, head } = view;
  const { width } = paper;
  const sheet = createSheet(paper, view);
  drawEdges(paper, [WELL, 1 - WELL]);
  drawHead(paper, head);

  const isP = state.settings.type === "pfet";
  // One row, one quantity: a shadow of the other type shows the band of this one.
  const layers = layersOf(view, (state) => {
    const { U, QK } = state.along(shares);
    const { WL, WV } = state.bandsAlong(channelAndWells);
    return { U, QK, W: isP ? WV : WL };
  });
  const [first, second, third] = threeRows(sheet);
  const { Cox, UT } = state.values;
  const inChannel = shares.map((place) => placeOfCut(place) * width);
  const rows: Row[] = [
    {
      ...first,
      title: "axis.channelVoltage",
      x: inChannel,
      lines: layers.map(({ U }) => U),
      scaleOf: aroundMiddle,
      written: inVolts,
      token: "foreground",
    },
    {
      ...second,
      title: "axis.channelCharge",
      x: inChannel,
      lines: layers.map(({ QK }) => QK),
      scaleOf: ({ to }, span) =>
        scaleOver(0, 1.15 * Math.max(to, Cox * UT), span),
      written: twoDigits,
      token: isP ? "kind-pr-border" : "kind-ue-border",
      isFilled: true,
    },
    {
      ...third,
      title: isP ? "axis.channelBandV" : "axis.channelBand",
      x: shares.map((u) => u * width),
      lines: layers.map(({ W }) => W),
      scaleOf: aroundMiddle,
      written: inVolts,
      token: "foreground",
    },
  ];
  for (const row of rows) titleRow(sheet, row.title, row);
  sheet.titleBelow("axis.positionChannel");
  sheet.writeTitles();
  for (const row of rows) drawRow(sheet, row, layers);
}
