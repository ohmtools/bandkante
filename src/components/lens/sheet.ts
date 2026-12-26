import { clamp } from "~/lib/clamp";
import { type Way, segments, sharp } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import {
  widthOf,
  write,
  writeTitle,
  type Style,
  type Written,
} from "~/components/canvas/text";
import type { Places } from "~/lib/places";
import { say, type TextKey } from "~/lib/texts";

import type { View } from "./view";

export interface Span {
  top: number;
  bottom: number;
}

export interface Scale extends Span {
  from: number;
  to: number;
  y: (value: number) => number;
}

export const scaleOver = (from: number, to: number, span: Span): Scale => ({
  ...span,
  from,
  to,
  y: (value) =>
    span.bottom - ((value - from) / (to - from)) * (span.bottom - span.top),
});

/** Smallest and largest of all values that are there */
export function extentOf(lines: readonly ArrayLike<number>[]) {
  let [from, to] = [Infinity, -Infinity];
  for (const line of lines)
    for (let i = 0; i < line.length; i++) {
      if (line[i] < from) from = line[i];
      if (line[i] > to) to = line[i];
    }
  return { from, to };
}

/** `share` of the extent more at both ends */
export function widened(
  { from, to }: { from: number; to: number },
  share: number,
) {
  const more = share * (to - from);
  return { from: from - more, to: to + more };
}

/** Height of a line at x px */
export function heightAt({ x, y }: Way, at: number) {
  let [before, i] = [0, x.length - 1];
  while (i - before > 1) {
    const middle = (before + i) >> 1;
    if (x[middle] < at) before = middle;
    else i = middle;
  }
  const share = Math.max(0, (at - x[i - 1]) / (x[i] - x[i - 1]));
  // At the edge of a metal the line has just begun.
  return Number.isNaN(y[i - 1]) ? y[i] : y[i - 1] + share * (y[i] - y[i - 1]);
}

/** Whether a line passes through a box */
function passes({ x, y }: Way, left: number, right: number, span: Span) {
  for (let i = 1; i < x.length; i++) {
    if (x[i] < left || x[i - 1] > right) continue;
    const at = (place: number) => {
      const share = (place - x[i - 1]) / (x[i] - x[i - 1] || 1);
      return y[i - 1] + clamp(share) * (y[i] - y[i - 1]);
    };
    const [a, b] = [at(left), at(right)];
    if (Math.min(a, b) < span.bottom && Math.max(a, b) > span.top) return true;
  }
  return false;
}

/** How far letters reach above and below their base line */
const REACH = {
  number: [9, 3],
  name: [9, 3],
  title: [9, 3],
  symbol: [9, 4],
} as const satisfies Record<Style, readonly [number, number]>;

interface Taken extends Span {
  left: number;
  right: number;
}

export interface Place {
  x: number;
  y: number;
}

interface Name extends Omit<Written, "x" | "y"> {
  /** In the order in which they are wished */
  at: readonly Place[];
  /** Lines that should not run through the letters */
  lines?: readonly Way[];
  /** Height of the line it names: no other one lies between them. */
  own?: number;
  /** Without room between these two places it is left out. */
  within?: readonly [left: number, right: number];
}

/** Width of the edge around letters, half of it outside them */
const HALO = 3;
/** For the curves */
export const areaOf = ({ height }: Pick<Paper, "height">): Span => ({
  top: 24,
  bottom: height - 18,
});
/** Base lines of the title above and the one below */
const TITLE = 14;
const TITLE_BELOW = 5;

/** What lenses have in common: the area for curves, titles, texts that keep out of each other's way */
export function createSheet(paper: Paper, { language }: View) {
  const { width, height } = paper;
  const taken: Taken[] = [];
  const area = areaOf(paper);

  const boxOf = (
    text: string,
    { style, size, align }: Omit<Written, "x" | "y">,
    { x, y }: Place,
  ) => {
    const wide = widthOf(paper, text, style, size);
    const left =
      x - { left: 0, center: wide / 2, right: wide }[align ?? "left"];
    const [above, below] = REACH[style];
    return { left, right: left + wide, top: y - above, bottom: y + below };
  };
  const isFree = (box: Taken) =>
    taken.every(
      (one) =>
        box.right <= one.left ||
        box.left >= one.right ||
        box.bottom <= one.top ||
        box.top >= one.bottom,
    );

  /** At the first place that is free, best without a line in the letters; without room it is left out. */
  function name(
    text: string,
    { at, lines = [], own, within, ...written }: Name,
  ) {
    const free = at.filter((place) => {
      const box = boxOf(text, written, place);
      const [left, right] = within ?? [0, width];
      return box.left >= left && box.right <= right && isFree(box);
    });
    const best =
      free.find((place) => {
        const { left, right, top, bottom } = boxOf(text, written, place);
        const halo = written.halo ? HALO / 2 : 0;
        const span = {
          top: Math.min(top - halo, (own ?? Infinity) + 3),
          bottom: Math.max(bottom + halo, (own ?? -Infinity) - 3),
        };
        return !lines.some((line) => passes(line, left, right, span));
      }) ?? free[0];
    if (!best) return;
    taken.push(boxOf(text, written, best));
    write(paper, text, { ...written, ...best });
  }

  /** Titles are written last, but everything else gives way to them. */
  const titles: (() => void)[] = [];
  function title(
    text: TextKey,
    place: Place & {
      align?: "right";
      room?: number;
      /** Nothing else stands at its height. */
      isAlone?: boolean;
    },
  ) {
    const { room = width, isAlone, ...at } = place;
    const whole = say(language, text);
    const fits = widthOf(paper, whole, "title") <= room;
    const shown = fits ? whole : whole.split(",")[0];
    const box = boxOf(shown, { style: "title", align: at.align }, at);
    taken.push(isAlone ? { ...box, right: width } : box);
    titles.push(() => writeTitle(paper, shown, at));
  }

  return {
    paper,
    area,
    say: (key: TextKey) => say(language, key),
    name,
    title,
    titleAbove: (text: TextKey, x = 6) =>
      title(text, { x, y: TITLE, room: width - x - 6 }),
    titleBelow: (text: TextKey) =>
      title(text, {
        x: width - 6,
        y: height - TITLE_BELOW,
        align: "right",
      }),
    /** Below everything that comes after it */
    writeTitles: () => {
      for (const write of titles.splice(0)) write();
    },
    /** A symbol beside its line; it gives way to the titles, at the bottom or at the top. */
    beside: (x: number, y: number): Place[] => [
      { x, y },
      { x, y: 28 },
      { x, y: height - 18 },
    ],
  };
}

export type Sheet = ReturnType<typeof createSheet>;

/** Lines over the full width at these heights */
export const drawGrid = (paper: Paper, heights: readonly number[]) =>
  segments(
    paper,
    heights.map((y) => [0, sharp(y), paper.width, sharp(y)] as const),
    { colour: paper.ink("grid") },
  );

export function drawEdges(paper: Paper, places: readonly number[]) {
  const { width, height, ink } = paper;
  segments(
    paper,
    places.map((u) => {
      const x = sharp(u * width);
      return [x, 0, x, height] as const;
    }),
    { colour: ink("ring"), dash: [4, 4] },
  );
}

/** Of the depletion zones; two that meet share one. */
export const edgesOf = ({ regions }: Places) => [
  ...new Set(
    regions
      .filter(({ kind }) => kind === "depletion")
      .flatMap(({ u0, u1 }) => [u0, u1]),
  ),
];

export function drawHead(paper: Paper, head: number | null) {
  if (head === null) return;
  const x = head * paper.width;
  segments(paper, [[x, 0, x, paper.height]], {
    colour: paper.ink("accent-red"),
    width: 2,
  });
}
