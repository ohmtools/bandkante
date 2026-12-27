import { expect, it } from "vitest";

import { mosfet } from ".";
import { type Given, solved } from "./testing";

const markOf = (given: Given, parameter: "UGS" | "UDS") =>
  mosfet.marks(solved(given)).find((mark) => mark.parameter === parameter)
    ?.value;

const SETTINGS = (["nfet", "pfet"] as const).flatMap((type) =>
  [-0.5, 0.05, 1, 3].flatMap((UDS) =>
    [5e-6, 1e-5, 1e-3].flatMap((L) =>
      [0, 1e18].map((NK): Given => ({ type, UDS, L, NK, UBS: -1 })),
    ),
  ),
);

it("the mark at the gate opens the channel exactly", () => {
  for (const given of SETTINGS) {
    const { a, aRev } = solved({ ...given, UGS: markOf(given, "UGS") }).values;
    expect(Math.abs(a ?? aRev!)).toBeLessThan(1e-9);
  }
});

it("the mark at the gate leads to the same effect from wherever one comes", () => {
  for (const given of SETTINGS) {
    const caseFrom = (UGS: number) =>
      solved({ ...given, UGS: markOf({ ...given, UGS }, "UGS") }).case;
    const cases = new Set([0, 0.5, 1, 2, 3, 5].map(caseFrom));
    expect(cases.size).toBe(1);
  }
});

it("the mark at the drain pinches the channel off exactly", () => {
  for (const given of SETTINGS) {
    const UDS = markOf(given, "UDS")!;
    const state = solved({ ...given, UDS });
    expect(state.values.a).toBeCloseTo(UDS, 9);
    expect(state.case).toBe("pinch");
  }
});

it("nothing pinches off without a channel at the source, though the drain may conduct", () => {
  const given = { UGS: 0.2, UDS: -0.5 };
  expect(solved(given).case).toBe("swapped");
  expect(markOf(given, "UDS")).toBeUndefined();
});
