import type { Way } from "~/components/canvas/lines";
import { type Box, createRoom } from "~/components/canvas/room";
import type { Chart, Curve, Guide, Line } from "~/lib/chart";
import { clamp } from "~/lib/clamp";
import { withoutSubscripts } from "~/lib/subscripts";

import { isInside, type Scale, scaleOf } from "./scale";

export interface Size {
  width: number;
  height: number;
}

interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Place {
  x: number;
  y: number;
}

interface PlacedNumber {
  text: string;
  at: number;
}

interface PlacedGuide {
  text: string;
  line: readonly [x1: number, y1: number, x2: number, y2: number];
  isUpright: boolean;
  /** Base line of the text; `end`: it ends there. */
  at: readonly [x: number, y: number];
  end?: boolean;
}

/** A chart in px */
export interface Layout {
  area: Area;
  x: readonly PlacedNumber[];
  y: readonly PlacedNumber[];
  /** Lines through 0, where it lies between the ends */
  zero: { x: number | null; y: number | null };
  guides: readonly PlacedGuide[];
  /** Guides beyond the axis, to be named below */
  below: readonly string[];
  /** The curves in view that have a name */
  legend: readonly Curve[];
  point: Place | null;
  /** Where the line from the point ends */
  foot: number;
  bars: readonly { x: number; y: number; width: number; height: number }[];
  /** A line breaks at NaN. */
  wayOf(line: Line): { x: number[]; y: number[] };
  /** `null` outside the area */
  placeOf(value: Place): Place | null;
}

const MARGIN = { left: 44, top: 22, right: 8, bottom: 38 };
/** Width of a character of the mono font with 11 px */
const CHARACTER = 6.6;
const widthOf = (text: string) => CHARACTER * withoutSubscripts(text).length;
const GAP = 4;
const LINE = 16;
/** From this share of the width on, a text beside a line has more room at its left. */
const MORE_AT_THE_LEFT = 0.6;
/** The operating point with its edge */
const POINT = 7;
/** Around the letters, in the colour of the ground */
const EDGE = 2;
/** Nothing lies farther out: a line that leaves is steep, but so short that its dashes cost no time. */
const FAR = 2e3;

export function layoutOf(chart: Chart, { width, height }: Size): Layout {
  const { curves, point, bars = [] } = chart;
  const x = scaleOf(
    chart.x,
    curves.flatMap(({ x, y }) =>
      Array.from(x).filter((_, i) => Number.isFinite(y[i])),
    ),
    point?.x ?? NaN,
  );
  const y = scaleOf(
    chart.y,
    curves.flatMap((curve) =>
      chart.y.log ? withoutDips(curve.y) : Array.from(curve.y),
    ),
    point?.y ?? NaN,
    { isUpright: true },
  );
  const longest = Math.max(0, ...y.ticks.map(({ text }) => text.length));
  const area = {
    left: chart.y.log
      ? MARGIN.left
      : Math.max(MARGIN.left, longest * CHARACTER + GAP),
    top: MARGIN.top,
    right: width - MARGIN.right,
    bottom: height - MARGIN.bottom,
  };
  const across = (share: number) =>
    area.left + share * (area.right - area.left);
  const up = (share: number) => {
    const at = area.bottom - share * (area.bottom - area.top);
    return clamp(at, -FAR, FAR);
  };
  const zero = {
    x: chart.x.log ? null : placeOfZero(x, across),
    y: chart.y.log ? null : placeOfZero(y, up),
  };
  const isSeen = ({ axis, at }: Guide) =>
    isInside((axis === "x" ? x : y).shareOf(at));
  const wayOf = (line: Line) => ({
    x: Array.from(line.x, (value) => across(x.shareOf(value))),
    y: Array.from(line.y, (value) => up(y.shareOf(value))),
  });
  const place = point && {
    x: across(x.shareOf(point.x)),
    // On a logarithmic axis it may be 0, or below the most decades that there are.
    y: up(Math.max(0, y.shareOf(point.y) || 0)),
  };

  return {
    area,
    x: bars.length
      ? []
      : x.ticks.map(({ share, text }) => ({ text, at: across(share) })),
    y: y.ticks.map(({ share, text }) => ({ text, at: up(share) })),
    zero,
    guides: placedGuides(chart.guides.filter(isSeen), {
      area,
      width,
      placeOf: {
        x: (at) => across(x.shareOf(at)),
        y: (at) => up(y.shareOf(at)),
      },
      point: place,
      lines: curves.map(wayOf),
    }),
    below: chart.guides
      .filter((guide) => !isSeen(guide))
      .map(({ text }) => text),
    legend: curves.filter((curve) => curve.name && isInView(curve, x, y)),
    point: place,
    foot: zero.y ?? area.bottom,
    bars: bars.map(({ value }, i) => {
      const share = (area.right - area.left) / bars.length;
      const top = up(y.shareOf(value));
      return {
        x: area.left + (i + 0.2) * share,
        y: top,
        width: 0.6 * share,
        height: area.bottom - top,
      };
    }),
    wayOf,
    placeOf: (value) => {
      const shares = [x.shareOf(value.x), y.shareOf(value.y)];
      return shares.every(isInside)
        ? { x: across(shares[0]), y: up(shares[1]) }
        : null;
    },
  };
}

/** Where a current passes 0, its magnitude falls as deep as a place happens to lie near: that must not decide where the axis begins. */
const withoutDips = (y: ArrayLike<number>) =>
  Array.from(y, (value, i) =>
    i > 0 && i < y.length - 1
      ? Math.max(value, Math.min(y[i - 1], y[i + 1]) || value)
      : value,
  );

function placeOfZero(scale: Scale, toPx: (share: number) => number) {
  const share = scale.shareOf(0);
  return share > 1e-9 && share < 1 - 1e-9 ? toPx(share) : null;
}

function isInView({ x, y }: Line, across: Scale, up: Scale) {
  const seen = Array.from(x).filter(
    (at, i) => isInside(across.shareOf(at)) && isInside(up.shareOf(y[i])),
  );
  return seen.length > 1;
}

type Beside = Pick<PlacedGuide, "at" | "end">;

/** The texts of guides: each in a row of its own, beside its line or over it, where neither the operating point nor another text is, best without a curve */
function placedGuides(
  guides: readonly Guide[],
  {
    area,
    width,
    placeOf,
    point,
    lines,
  }: {
    area: Area;
    width: number;
    placeOf: Record<"x" | "y", (at: number) => number>;
    point: Place | null;
    lines: readonly Way[];
  },
): PlacedGuide[] {
  const upright = guides.filter(({ axis }) => axis === "x");
  const low = upright.filter(({ isLow }) => isLow);
  const high = upright.filter(({ isLow }) => !isLow);
  const rows = Math.floor((area.bottom - area.top) / LINE);

  const room = createRoom();
  if (point)
    room.take({
      left: point.x - POINT,
      right: point.x + POINT,
      top: point.y - POINT,
      bottom: point.y + POINT,
    });
  const lineOf = ({ axis, at }: Guide): PlacedGuide["line"] => {
    const place = placeOf[axis](at);
    return axis === "x"
      ? [place, area.top, place, area.bottom]
      : [area.left, place, area.right, place];
  };
  // A curve in the letters is as bad as two of the straight lines.
  const crossing = [
    ...lines,
    ...lines,
    ...guides
      .map(lineOf)
      .map(([x1, y1, x2, y2]): Way => ({ x: [x1, x2], y: [y1, y2] })),
  ];
  const placed = (text: string, wishes: readonly Beside[]) => {
    const wide = widthOf(text);
    const boxOf = ({ at: [x, y], end }: Beside): Box => ({
      left: end ? x - wide : x,
      right: end ? x : x + wide,
      top: y - 9,
      bottom: y + 3,
    });
    const all = wishes.map((wish) => {
      const box = boxOf(wish);
      const clear = { ...box, top: box.top - EDGE, bottom: box.bottom + EDGE };
      return { ...wish, box, clear };
    });
    const { at, end } = room.first(all, crossing) ?? all[0];
    return { at, ...(end && { end }) };
  };

  return guides.map((guide): PlacedGuide => {
    const { axis, text, isLow } = guide;
    const at = placeOf[axis](guide.at);
    if (axis === "y")
      return {
        text,
        isUpright: false,
        line: lineOf(guide),
        ...placed(text, [{ at: [area.left + GAP, at - GAP] }]),
      };
    const wide = widthOf(text) + GAP;
    const besideAt = (y: number) => {
      const left: Beside = { at: [at - GAP, y], end: true };
      const right: Beside = { at: [at + GAP, y] };
      const over: Beside = { at: [area.left, y] };
      const fitsLeft = at - wide >= area.left;
      const fitsRight = at + wide <= width;
      const prefersLeft = isLow || at >= MORE_AT_THE_LEFT * width;
      return [
        ...(fitsLeft && prefersLeft ? [left] : []),
        ...(fitsRight ? [right] : []),
        ...(fitsLeft && !prefersLeft ? [left] : []),
        ...(fitsLeft ? [] : [over]),
      ];
    };
    const own = isLow
      ? low.length - 1 - low.indexOf(guide)
      : high.indexOf(guide);
    const heights = Array.from({ length: Math.max(1, rows - own) }, (_, i) =>
      isLow
        ? area.bottom - 10 - LINE * (own + i)
        : area.top + 10 + LINE * (own + i),
    );
    return {
      text,
      isUpright: true,
      line: lineOf(guide),
      ...placed(text, heights.flatMap(besideAt)),
    };
  });
}
