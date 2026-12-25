import { expect, test } from "vitest";

import { beginsAtEdge } from "./edge";

const touches = (...all: number[]) => all.map((clientX) => ({ clientX }));

test("one finger within 28px of the left or right edge would leave the page", () => {
  for (const [x, isAtEdge] of [
    [0, true],
    [28, true],
    [29, false],
    [361, false],
    [362, true],
    [390, true],
  ] as const)
    expect(beginsAtEdge(touches(x), 390), String(x)).toBe(isAtEdge);
});

test("two fingers never do", () => {
  expect(beginsAtEdge(touches(10, 200), 390)).toBe(false);
  expect(beginsAtEdge(touches(200, 10), 390)).toBe(false);
});
