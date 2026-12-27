import { expect, test } from "vitest";

import { COLOURS } from "~/lib/shadows";

import { CURVE_DASHES, SHADOW_DASHES } from "./dashes";

test("no two shadows look alike without their colours, and none like the solid curve of the state", () => {
  const dashes = COLOURS.map((colour) => SHADOW_DASHES[colour].join(" "));
  expect(new Set([...dashes, ""]).size).toBe(COLOURS.length + 1);
});

test("no gap makes a short piece of a curve vanish", () => {
  const all = [...CURVE_DASHES, ...Object.values(SHADOW_DASHES)];
  const gaps = all.flatMap((dash) => dash.filter((_, i) => i % 2));
  expect(Math.max(...gaps)).toBeLessThanOrEqual(3);
});
