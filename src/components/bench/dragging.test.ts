import { expect, test } from "vitest";

import { placeAfterPull, placeOn } from "./dragging";

test("the way of a thumb begins and ends 8px inside its track, and beyond it stays at the ends", () => {
  const width = 316;
  const places = [8, width / 2, width - 8, -50, width + 50].map((at) =>
    placeOn(at, width),
  );
  expect(places).toEqual([0, 0.5, 1, 0, 1]);
});

test("0.6 of the device is the whole way of a handle", () => {
  const width = 500 / 0.6;
  expect(placeAfterPull(0.5, 50, width)).toBeCloseTo(0.6, 12);
  expect(placeAfterPull(0.5, -50, width)).toBeCloseTo(0.4, 12);
  expect(placeAfterPull(0.5, 400, width)).toBe(1);
  expect(placeAfterPull(0.5, -400, width)).toBe(0);
});
