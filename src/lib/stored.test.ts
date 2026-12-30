import { expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { solved } from "~/lib/devices";
import { settingsWith } from "~/lib/parameters";

import { begunWith, largestIn, minorityLines } from "./stored";

const junction = (U: number, metal = false) =>
  solved("junction", settingsWith("junction", { U, metal }), DEFAULTS);

it("each neutral region has the line of its minorities, a metal none", () => {
  const carriers = (metal: boolean) =>
    minorityLines(junction(0.5, metal)).map(({ carrier }) => carrier);
  expect(carriers(false)).toEqual(["n", "p"]);
  expect(carriers(true)).toEqual(["p"]);
});

it("a process has room for its beginning and for its end, whichever has more", () => {
  const [on, off] = [junction(0.6), junction(-5)];
  const most = largestIn(minorityLines(on));
  expect(begunWith(on, off).most).toBe(most);
  expect(begunWith(off, on).most).toBe(most);
  expect(begunWith(on, off).lines).toEqual(minorityLines(on));
});
