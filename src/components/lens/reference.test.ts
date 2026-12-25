import { describe, expect, test } from "vitest";

import type { Area, Line, Text } from "~/components/canvas/testing";
import type { Lens } from "~/lib/lenses";
import type { Simulation } from "~/lib/settings";

import { reference } from "../../../test/reference";
import { drawnLens, type Given } from "./testing";

type Box = [number, number, number, number];
type Way = Line["ways"][number];

interface ExpectedLine {
  colour: string;
  width?: number;
  dash?: string;
  /** Heights at 21 even places over the width; null where there is no line in the picture */
  y?: (number | null)[];
  from?: number;
  to?: number;
  box?: Box;
  ways?: (Box | [Way])[];
}

interface Case {
  sim: Simulation;
  lens: string;
  size: [number, number];
  shadows?: Given[];
  head?: number;
}

const NAMES: Record<string, Lens> = {
  Bands: "bands",
  Densities: "densities",
  "Field and charge": "field",
  Currents: "currents",
  Across: "cross",
  "Along the channel": "along",
};

/** A curve in the reference begins at an even place of the screen, not at the edge of its region. */
const STEP = 4;

const isNear = (a: number, b: number, room: number) => Math.abs(a - b) <= room;
const areNear = (a: number[], b: number[], room: number) =>
  a.length === b.length && a.every((one, i) => isNear(one, b[i], room));

/** [left, top, right, bottom] */
const boxOf = (way: Way): Box => {
  const [x, y] = [way.map(([x]) => x), way.map(([, y]) => y)];
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
};

function heightAt(way: Way, x: number) {
  const i = way.findIndex(([at]) => at >= x - 1e-6);
  if (i < 0 || way[0][0] > x + 1e-6) return NaN;
  const [x1, y1] = way[i];
  const [x0, y0] = way[Math.max(0, i - 1)];
  return x1 === x0 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}

const isLength = ({ ways: [start, , end], ways }: Line) =>
  ways.length === 3 && start[0][0] === start[1][0] && end[0][0] === end[1][0];

function isSame(
  line: Line,
  expected: ExpectedLine,
  [width, height]: [number, number],
  room: number,
) {
  const { colour, dash = "", ways, box, y, from, to } = expected;
  const isSteep = colour === "muted-foreground" && to! - from! < 150;
  if (line.colour !== colour || line.dash !== dash) return false;
  if (line.width !== (expected.width ?? 1)) return false;
  if (!y) {
    const wanted = box
      ? [box]
      : ways!.map((way) =>
          typeof way[0] === "number"
            ? boxOf([
                [way[0], way[1] as number],
                [way[2] as number, way[3] as number],
              ])
            : boxOf(way[0] as Way),
        );
    return line.ways.every((way) =>
      wanted.some((one) => areNear(boxOf(way), one, room)),
    );
  }
  // A dimension line has an upright at each end, here only its long way counts.
  const isDimension = isLength(line);
  const long = line.ways[isDimension ? 1 : 0];
  const way = long[0][0] > long.at(-1)![0] ? long.toReversed() : long;
  if (!isNear(way[0][0], from!, STEP) || !isNear(way.at(-1)![0], to!, STEP))
    return false;
  return y.every((wanted, i) => {
    const actual = heightAt(way, (i / 20) * width);
    if (wanted !== null)
      return isNear(actual, wanted, isDimension || isSteep ? 4 : room);
    const isFlat = Math.abs(way[0][0] - way.at(-1)![0]) < 0.2 * width;
    return !(actual >= 24 && actual <= height - 18) || isFlat || isDimension;
  });
}

const cases = reference<
  Given,
  {
    texts: Text[];
    lines: ExpectedLine[];
    areas: { box: Box; colour: string }[];
  },
  Case
>("pictures-lenses").cases;

const short = (one: unknown) =>
  JSON.stringify(one, (_, value: unknown) =>
    typeof value === "number" ? Math.round(10 * value) / 10 : value,
  ).slice(0, 260);

/** Straight lines one by one, whether they were drawn together or not; a dimension line stays whole. */
const apart = (lines: Line[]) =>
  lines.flatMap((line) =>
    line.ways.length > 1 &&
    line.ways.every((way) => way.length === 2) &&
    !isLength(line)
      ? line.ways.map((way) => ({ ...line, ways: [way] }))
      : [line],
  );

const expectedApart = (lines: ExpectedLine[]) =>
  lines.flatMap((line) =>
    line.ways ? line.ways.map((way) => ({ ...line, ways: [way] })) : [line],
  );

/** Of a mirrored picture the reference holds where it is drawn, not where it is seen. */
const seen = (box: Box, isMirrored: boolean, width: number): Box =>
  isMirrored ? [2 * width - box[2], box[1], 2 * width - box[0], box[3]] : box;

describe("900 × 290", () => {
  test.each(cases)("$name", ({ given, expected, tolerance, ...rest }) => {
    const { state, texts, ...drawn } = drawnLens(
      rest.sim,
      NAMES[rest.lens],
      given,
      rest,
    );
    const lines = apart(drawn.lines);
    const { areas } = drawn;
    const isMirrored =
      rest.lens === "Currents" &&
      state.simulation === "bipolar" &&
      state.shares.isInverse;
    const wanted = {
      lines: expectedApart(expected.lines),
      areas: expected.areas.map(({ box, colour }) => ({
        box: colour.startsWith("card")
          ? box
          : seen(box, isMirrored, rest.size[0]),
        colour,
      })),
    };
    const room = tolerance!;
    const same = (line: Line, one: ExpectedLine) =>
      isSame(line, one, rest.size, room);
    expect([
      ...differences(texts, expected.texts, room),
      ...wanted.lines
        .filter((one) => !lines.some((line) => same(line, one)))
        .map((one) => `line missing: ${short(one)}`),
      ...lines
        .filter((line) => !wanted.lines.some((one) => same(line, one)))
        .map(
          ({ ways, ...ink }) =>
            `line too many: ${short({ ...ink, ways: ways.map((way) => [way[0], way.at(-1)]) })}`,
        ),
      ...differentAreas(areas, wanted.areas, room),
    ]).toEqual([]);
  });
});

function differentAreas(
  actual: Area[],
  expected: { box: Box; colour: string }[],
  room: number,
) {
  const isSame = (
    a: { box: Box; colour: string },
    b: { box: Box; colour: string },
  ) => a.colour === b.colour && areNear(a.box, b.box, room);
  return [
    ...expected
      .filter((one) => !actual.some((area) => isSame(area, one)))
      .map((one) => `area missing: ${short(one)}`),
    ...actual
      .filter((area) => !expected.some((one) => isSame(area, one)))
      .map(({ box, colour }) => `area too many: ${short({ box, colour })}`),
  ];
}

function differences(actual: Text[], expected: Text[], room: number) {
  const isSame = (a: Text, b: Text) =>
    a.text === b.text &&
    a.font === b.font &&
    a.colour === b.colour &&
    a.halo === b.halo &&
    areNear([a.x0, a.x1, a.y], [b.x0, b.x1, b.y], room);
  return [
    ...expected
      .filter((one) => !actual.some((text) => isSame(text, one)))
      .map((one) => `text missing: ${short(one)}`),
    ...actual
      .filter((text) => !expected.some((one) => isSame(text, one)))
      .map((one) => `text too many: ${short(one)}`),
  ];
}

const small = reference<Given, { texts: Text[] }, Case>(
  "pictures-lenses-small",
).cases;

describe("358 × 200", () => {
  test.each(small)("$name", ({ given, expected, tolerance, ...rest }) => {
    const { texts } = drawnLens(rest.sim, NAMES[rest.lens], given, rest);
    expect(differences(texts, expected.texts, tolerance!)).toEqual([]);
  });
});
