import { describe, expect, it } from "vitest";

import { recording } from "~/components/canvas/testing";
import { WELL } from "~/lib/places";

import { type Given, stateWith } from "../lens/testing";
import { drawDevice, drawOnDevice } from "./draw";
import { ionsInMosfet, layoutOf } from "./mosfet";

const SIZE = { width: 900, height: 234 };

const bareUnderGate = (given: Given) => {
  const state = stateWith("mosfet", given);
  const [from, to] = [WELL * 900 + 20, (1 - WELL) * 900 - 20];
  return ionsInMosfet(state, layoutOf(state, SIZE), SIZE).filter(
    ({ x, isBare }) => isBare && x > from && x < to,
  );
};

describe("The MOSFET", () => {
  it.each(["nfet", "pfet"] as const)(
    "has no depletion zone under the gate in accumulation: %s",
    (type) => {
      for (const UDS of [0, 5])
        expect(bareUnderGate({ type, UGS: -2, UDS })).toEqual([]);
      const rows = new Set(bareUnderGate({ type, UGS: 1 }).map(({ y }) => y));
      expect(rows.size).toBeGreaterThan(2);
    },
  );

  it("has its names over the carriers, everything else below them", () => {
    const state = stateWith("mosfet", {});
    const [below, over] = [recording(900, 234), recording(900, 234)];
    drawDevice(below.paper, state);
    drawOnDevice(over.paper, { state, head: 0.5, language: "de" });
    expect(below.drawn().texts).toEqual([]);
    expect(over.drawn().texts).toHaveLength(6);
  });
});
