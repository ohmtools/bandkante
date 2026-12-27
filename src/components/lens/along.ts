import { areaTo, curve } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { clamp } from "~/lib/clamp";
import type { MosfetState } from "~/lib/mosfet/state";
import { trimmed } from "~/lib/numbers";
import { WELL } from "~/lib/places";

import { placeInChannel, placeOfCut } from "../device/cut";
import { drawHead } from "../device/frame";
import { numberAt, threeRows, titleRow, wayOver } from "./rows";
import {
  createSheet,
  drawEdges,
  extentOf,
  scaleOver,
  type Span,
} from "./sheet";
import type { View } from "./view";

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

function aroundMiddle(lines: readonly Float64Array[], row: Span) {
  const { from, to } = extentOf(lines);
  const middle = (from + to) / 2;
  const half = 0.65 * Math.max(to - from, LEAST_SPAN);
  return scaleOver(middle - half, middle + half, inside(row));
}

/** Channel voltage and charge over the place in the channel, the band edge at the surface from source to drain */
export function drawAlong(paper: Paper, view: View<MosfetState>) {
  const { state, shadows, head } = view;
  const { ink, width } = paper;
  const sheet = createSheet(paper, view);
  drawEdges(paper, [WELL, 1 - WELL]);
  drawHead(paper, head);

  const isP = state.settings.type === "pfet";
  // One row, one quantity: a shadow of the other type shows the band of this one.
  const curvesOf = (state: MosfetState) => {
    const { U, QK } = state.along(shares);
    const { WL, WV } = state.bandsAlong(channelAndWells);
    return { U, QK, W: isP ? WV : WL };
  };
  const all = [
    ...shadows.map(({ colour, state }) => ({
      ...curvesOf(state),
      colour,
      thick: 1.5,
    })),
    { ...curvesOf(state), colour: null, thick: 2 },
  ];
  const [first, second, third] = threeRows(sheet);

  const { Cox, UT } = state.values;
  const mostCharge = Math.max(extentOf(all.map(({ QK }) => QK)).to, Cox * UT);
  const inChannel = shares.map((place) => placeOfCut(place) * width);
  const overAll = shares.map((u) => u * width);
  const rows = (
    [
      {
        title: "axis.channelVoltage",
        row: first,
        key: "U",
        scale: aroundMiddle(
          all.map(({ U }) => U),
          first,
        ),
        token: "foreground",
      },
      {
        title: "axis.channelCharge",
        row: second,
        key: "QK",
        scale: scaleOver(0, 1.15 * mostCharge, inside(second)),
        token: isP ? "kind-pr-border" : "kind-ue-border",
      },
      {
        title: isP ? "axis.channelBandV" : "axis.channelBand",
        row: third,
        key: "W",
        scale: aroundMiddle(
          all.map(({ W }) => W),
          third,
        ),
        token: "foreground",
      },
    ] as const
  ).map((one) => ({
    ...one,
    ways: all.map(({ [one.key]: values, colour, thick }) => ({
      colour,
      thick,
      way: wayOver(one.key === "W" ? overAll : inChannel, values, one.scale.y),
    })),
  }));
  for (const { title, row } of rows) titleRow(sheet, title, row);
  sheet.titleBelow("axis.positionChannel");
  sheet.writeTitles();

  for (const { row, key, scale, token, ways } of rows) {
    for (const { way, colour, thick } of ways) {
      if (key === "QK" && !colour)
        areaTo(paper, way, scale.y(0), ink(token, 0.2));
      curve(paper, way, { colour: ink(colour ?? token), width: thick });
    }
    const { from, to } = extentOf(all.map(({ [key]: values }) => values));
    const lines = ways.map(({ way }) => way);
    /** Beside its height, above it or below it */
    const heights = (value: number) =>
      [4, -5, 14].map((by) =>
        clamp(scale.y(value) + by, row.top + 13, row.bottom - 6),
      );
    const [largest, smallest] = [to, from].map((value) =>
      trimmed(key !== "QK" && Math.abs(value) < NOISE ? 0 : value, 2),
    );
    numberAt(sheet, largest, heights(to), lines);
    if (heights(from)[0] - heights(to)[0] >= 12 && smallest !== largest)
      numberAt(sheet, smallest, heights(from), lines);
  }
}
