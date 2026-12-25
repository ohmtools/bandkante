import { describe, expect, it } from "vitest";

import { recording } from "~/components/canvas/testing";
import { WELL } from "~/lib/places";

import { type Given, stateWith } from "../lens/testing";
import { drawDevice } from "./draw";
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

  it("has its names over the carriers", () => {
    const { paper, drawn } = recording(900, 234);
    const carriers = [0.1, 0.5, 0.9].map((u) => ({
      key: String(u),
      kind: "electron" as const,
      u,
      v: 0.5,
      opacity: 1,
    }));
    drawDevice(paper, {
      state: stateWith("mosfet", {}),
      particles: { carriers, flashes: [] },
      head: 0.5,
      thought: null,
      language: "de",
    });
    const { all } = drawn();
    const last = all.findLastIndex(
      (one) => one.kind === "area" && one.colour === "kind-ue-border",
    );
    const names = all.flatMap((one, i) => (one.kind === "text" ? [i] : []));
    expect(last).toBeGreaterThan(0);
    expect(names).toHaveLength(6);
    expect(Math.min(...names)).toBeGreaterThan(last);
  });
});
