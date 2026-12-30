import type { Layered } from "~/lib/profile";

/** The minorities of one neutral region along it, cm and cm⁻³ */
export interface MinorityLine {
  carrier: "n" | "p";
  x: Float64Array;
  density: Float64Array;
}

/** What a process began with, so that a picture can show what has become of it */
export interface Began {
  lines: readonly MinorityLine[];
  /** The largest density at its beginning and at its end: an axis that has room for both stands still meanwhile. */
  most: number;
}

const PLACES = 160;

export const minorityLines = ({ regions, profile }: Layered): MinorityLine[] =>
  regions.flatMap(({ kind, from, to }) => {
    if ((kind !== "n" && kind !== "p") || to <= from) return [];
    const x = Float64Array.from(
      { length: PLACES + 1 },
      (_, i) => from + (i / PLACES) * (to - from),
    );
    const carrier = kind === "n" ? "p" : "n";
    return [{ carrier, x, density: profile(x)[carrier] }];
  });

export const largestIn = (lines: readonly MinorityLine[]) =>
  lines.reduce(
    (most, { density }) =>
      density.reduce((most, one) => Math.max(most, one), most),
    0,
  );

export function begunWith(shown: Layered, end: Layered): Began {
  const lines = minorityLines(shown);
  return {
    lines,
    most: Math.max(largestIn(lines), largestIn(minorityLines(end))),
  };
}
