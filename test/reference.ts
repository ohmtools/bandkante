import { readFileSync } from "node:fs";

import { expect } from "vitest";

export interface Case<Given, Expected> {
  name: string;
  given: Given;
  expected: Expected;
  tolerance?: number;
}

/** A file of `test/reference/`: what it is about stands in its `about`. */
export const reference = <Given, Expected, Rest = unknown>(name: string) =>
  JSON.parse(readFileSync(`test/reference/${name}.json`, "utf8")) as {
    cases: (Case<Given, Expected> & Rest)[];
  } & Record<string, unknown>;

/** Numbers within `tolerance` of the expected one, relative, or absolute below `floor`; all else equal */
export function expectClose(
  actual: unknown,
  expected: unknown,
  tolerance: number,
  floor = 0,
  path = "",
) {
  if (typeof expected === "number") {
    const room = Math.max(Math.abs(expected) * tolerance, floor);
    const isClose =
      typeof actual === "number" && Math.abs(actual - expected) <= room;
    if (!isClose)
      expect.fail(`${path || "value"}: ${String(actual)}, not ${expected}`);
  } else if (expected !== null && typeof expected === "object") {
    if (actual === null || typeof actual !== "object")
      expect.fail(`${path || "value"}: ${String(actual)}, not an object`);
    for (const [key, value] of Object.entries(expected))
      expectClose(
        (actual as Record<string, unknown>)[key],
        value,
        tolerance,
        floor,
        path ? `${path}.${key}` : key,
      );
  } else expect(actual, path).toEqual(expected);
}
