import { describe, expect, it } from "vitest";

import { recording } from "~/components/canvas/testing";
import { particlesAt, swarmOf } from "~/lib/particles";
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

  it("has a shallower depletion zone with a higher doping of the bulk, under the gate and below source and drain (p. 321)", () => {
    const layouts = [1e15, 1e16, 1e17, 1e18].map((NA) =>
      layoutOf(stateWith("mosfet", { NA, UGS: 2 }), SIZE),
    );
    const depths = [
      layouts.map(({ dS }) => dS),
      layouts.map(({ dD }) => dD),
      layouts.map(({ zone }) => zone[0][0][1]),
      layouts.map(({ zone }) => zone[1][2][1]),
    ];
    for (const deep of depths)
      expect(deep).toEqual(deep.toSorted((a, b) => b - a));
    for (const deep of depths) expect(new Set(deep).size).toBe(4);
  });

  it("has a depletion zone that stays as deep from the threshold on, as in the lens (supplement p. 74)", () => {
    const [weak, strong, stronger] = [0, 3, 5].map(
      (UGS) => layoutOf(stateWith("mosfet", { UGS, UDS: 0 }), SIZE).dS,
    );
    expect(weak).toBeLessThan(strong);
    expect(stronger).toBeCloseTo(strong, 9);
  });

  it("shows source and drain alike without a voltage between them (p. 266)", () => {
    const state = stateWith("mosfet", { UDS: 0 });
    const { paper, drawn } = recording(900, 234);
    drawDevice(paper, state);
    const wells = drawn().areas.filter(({ colour }) => colour === "kind-ue");
    expect(wells).toHaveLength(2);
    const [source, drain] = wells.map(
      ({ box: [left, top, right, bottom] }) => ({
        width: right - left,
        height: bottom - top,
      }),
    );
    expect(drain.width).toBeCloseTo(source.width, 6);
    expect(drain.height).toBeCloseTo(source.height, 6);
  });

  it("has its names over the carriers, everything else below them", () => {
    const state = stateWith("mosfet", {});
    const [below, over] = [recording(900, 234), recording(900, 234)];
    drawDevice(below.paper, state);
    drawOnDevice(over.paper, { state, head: 0.5, language: "de" });
    expect(below.drawn().texts).toEqual([]);
    // Of the parts and of the voltages
    expect(over.drawn().texts).toHaveLength(6 + 3);
  });

  it.each(["nfet", "pfet"] as const)(
    "a reverse voltage at the substrate widens the depletion zone below source and drain, too (p. 301, 302): %s",
    (type) => {
      // So high that the rows of ions lie close
      const size = { width: 900, height: 700 };
      const depthAt = (part: number, given: Given) => {
        const state = stateWith("mosfet", { type, UDS: 0, ...given });
        const bare = ionsInMosfet(state, layoutOf(state, size), size).filter(
          ({ x, isBare }) => isBare && Math.abs(x - part * size.width) < 40,
        );
        return Math.max(...bare.map(({ y }) => y));
      };
      const under = { source: 0, gate: 0.5, drain: 1 };
      for (const [name, part] of Object.entries(under))
        expect(depthAt(part, { UBS: -3 }), name).toBeGreaterThan(
          depthAt(part, { UBS: 0 }),
        );
    },
  );
});

describe("The holes of the substrate", () => {
  /** All of them, and those that stand in the depletion zone: an ion without its hole lies below them. */
  function holesOf(given: Given) {
    const state = stateWith("mosfet", given);
    const bare = ionsInMosfet(state, layoutOf(state, SIZE), SIZE).filter(
      ({ isBare }) => isBare,
    );
    const holes = particlesAt(swarmOf(state), 0, state)
      .carriers.filter(({ kind }) => kind === "hole")
      .map(({ u, v }) => ({ x: u * SIZE.width, y: v * SIZE.height }));
    const inZone = holes.filter((hole) =>
      bare.some(({ x, y }) => Math.abs(x - hole.x) < 8 && y > hole.y),
    );
    return { holes, inZone };
  }

  it("fill it below the depletion zone, and in accumulation up to the gate", () => {
    expect(holesOf({}).holes.length).toBeGreaterThan(50);
    const { holes } = holesOf({ UGS: -2, UDS: 0 });
    const atGate = holes.filter(({ y }) => y < 0.45 * SIZE.height);
    expect(atGate.length).toBeGreaterThan(20);
  });

  it("stay below the source where only the zone at the drain is deep", () => {
    const { holes } = holesOf({ NA: 1e16, UGS: 3, UDS: 5 });
    const [atSource, atDrain] = [
      holes.filter(({ x }) => x < 0.3 * SIZE.width),
      holes.filter(({ x }) => x > 0.6 * SIZE.width && x < 0.8 * SIZE.width),
    ];
    expect(atSource.length).toBeGreaterThan(12);
    expect(atDrain.length).toBeLessThan(6);
  });

  it("leave the depletion zone, however deep it is", () => {
    for (const given of [{ UBS: -3 }, { NA: 1e15, UBS: -3 }]) {
      const { holes, inZone } = holesOf(given);
      // A pair of the reverse current has just come into being there.
      expect(
        inZone.length,
        `${inZone.length} of ${holes.length}`,
      ).toBeLessThanOrEqual(3);
    }
  });
});
