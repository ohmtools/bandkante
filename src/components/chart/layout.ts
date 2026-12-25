import type { Chart, Curve, Guide, Line } from "~/lib/chart";

import { isInside, type Scale, scaleOf } from "./scale";

export interface Size {
  width: number;
  height: number;
}

export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Place {
  x: number;
  y: number;
}

export interface PlacedNumber {
  text: string;
  at: number;
}

export interface PlacedGuide {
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
const GAP = 4;
const LINE = 16;
/** From this share of the width on, a text beside a line has more room at its left. */
const MORE_AT_THE_LEFT = 0.6;
/** Nothing lies farther out: there no curve is in view, and a line that leaves is steep. */
const FAR = 1e5;

export function layoutOf(chart: Chart, { width, height }: Size): Layout {
  const { curves, point, bars = [] } = chart;
  const x = scaleOf(
    chart.x,
    curves.flatMap((curve) => Array.from(curve.x)),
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
    return Math.min(FAR, Math.max(-FAR, at));
  };
  const zero = {
    x: chart.x.log ? null : placeOfZero(x, across),
    y: chart.y.log ? null : placeOfZero(y, up),
  };
  const isSeen = ({ axis, at }: Guide) =>
    isInside((axis === "x" ? x : y).shareOf(at));

  return {
    area,
    x: bars.length
      ? []
      : x.ticks.map(({ share, text }) => ({ text, at: across(share) })),
    y: y.ticks.map(({ share, text }) => ({ text, at: up(share) })),
    zero,
    guides: placedGuides(chart.guides.filter(isSeen), area, width, {
      x: (at) => across(x.shareOf(at)),
      y: (at) => up(y.shareOf(at)),
    }),
    below: chart.guides
      .filter((guide) => !isSeen(guide))
      .map(({ text }) => text),
    legend: curves.filter((curve) => curve.name && isInView(curve, x, y)),
    point: point && {
      x: across(x.shareOf(point.x)),
      // On a logarithmic axis it may be 0, or below the most decades that there are.
      y: up(Math.max(0, y.shareOf(point.y) || 0)),
    },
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
    wayOf: (line) => ({
      x: Array.from(line.x, (value) => across(x.shareOf(value))),
      y: Array.from(line.y, (value) => up(y.shareOf(value))),
    }),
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
      ? Math.max(value, Math.min(y[i - 1], y[i + 1]))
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

/** The texts of upright guides stand below each other, so that none lies on another. */
function placedGuides(
  guides: readonly Guide[],
  area: Area,
  width: number,
  placeOf: Record<"x" | "y", (at: number) => number>,
): PlacedGuide[] {
  const upright = guides.filter(({ axis }) => axis === "x");
  const low = upright.filter(({ isLow }) => isLow);
  const high = upright.filter(({ isLow }) => !isLow);

  return guides.map((guide) => {
    const { axis, text, isLow } = guide;
    const at = placeOf[axis](guide.at);
    if (axis === "y")
      return {
        text,
        isUpright: false,
        line: [area.left, at, area.right, at],
        at: [area.left + GAP, at - GAP],
      };
    const y = isLow
      ? area.bottom - 10 - LINE * (low.length - 1 - low.indexOf(guide))
      : area.top + 10 + LINE * high.indexOf(guide);
    const room = CHARACTER * text.length + GAP;
    const fitsLeft = at - room >= area.left;
    const fitsRight = at + room <= width;
    const prefersLeft = isLow || at >= MORE_AT_THE_LEFT * width;
    const isLeft = fitsLeft && (prefersLeft || !fitsRight);
    return {
      text,
      isUpright: true,
      line: [at, area.top, at, area.bottom],
      at: [isLeft ? at - GAP : fitsRight ? at + GAP : area.left, y],
      ...(isLeft && { end: true }),
    };
  });
}
