import { areaTo, curve } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { clamp } from "~/lib/clamp";
import type { MosfetState } from "~/lib/mosfet/state";
import { trimmed } from "~/lib/numbers";
import { WELL } from "~/lib/places";

import { placeOfCut } from "../device/cut";
import { numberAt, threeRows, titleRow, wayOver } from "./rows";
import {
  createSheet,
  drawEdges,
  drawHead,
  extentOf,
  scaleOver,
  type Span,
} from "./sheet";
import type { View } from "./view";

const STEPS = 144;
const channel = Float64Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);

/** V: with less a flat channel would show how numbers are rounded. */
const LEAST_SPAN = 0.05;
/** V: what rounding leaves of 0 */
const NOISE = 1e-9;

const inside = ({ top, bottom }: Span): Span => ({
  top: top + 4,
  bottom: bottom - 4,
});

function aroundMiddle(lines: readonly Float64Array[], row: Span) {
  const { from, to } = extentOf(lines);
  const middle = (from + to) / 2;
  const half = 0.65 * Math.max(to - from, LEAST_SPAN);
  return scaleOver(middle - half, middle + half, inside(row));
}

/** Channel voltage, charge and band edge at the surface, over the place in the channel */
export function drawAlong(paper: Paper, view: View<MosfetState>) {
  const { state, shadows, head } = view;
  const { ink, width } = paper;
  const sheet = createSheet(paper, view);
  drawEdges(paper, [WELL, 1 - WELL]);
  drawHead(paper, head);

  const isP = state.settings.type === "pfet";
  // One row, one quantity: a shadow of the other type shows the band of this one.
  const curvesOf = (state: MosfetState) => {
    const { U, QK, WL, WV } = state.along(channel);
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
  const x = channel.map((place) => placeOfCut(place) * width);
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
      way: wayOver(x, values, one.scale.y),
    })),
  }));
  for (const { title, row, ways } of rows)
    titleRow(
      sheet,
      title,
      row,
      ways.map(({ way }) => way),
    );
  sheet.titleBelow("axis.positionChannel");
  sheet.writeTitles();

  for (const { row, key, scale, token, ways } of rows) {
    for (const { way, colour, thick } of ways) {
      if (key === "QK" && !colour)
        areaTo(paper, way, scale.y(0), ink(token, 0.2));
      curve(paper, way, { colour: ink(colour ?? token), width: thick });
    }
    const { from, to } = extentOf(all.map(({ [key]: values }) => values));
    const beside = (value: number) =>
      clamp(scale.y(value) + 4, row.top + 13, row.bottom - 6);
    const [largest, smallest] = [to, from].map((value) =>
      trimmed(key !== "QK" && Math.abs(value) < NOISE ? 0 : value, 2),
    );
    numberAt(sheet, largest, beside(to));
    if (beside(from) - beside(to) >= 12 && smallest !== largest)
      numberAt(sheet, smallest, beside(from));
  }
}
