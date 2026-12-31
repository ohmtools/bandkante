import { describe, expect, it } from "vitest";

import { recording } from "~/components/canvas/testing";
import type { StateOf } from "~/lib/device";
import { placesOf } from "~/lib/places";
import type { Simulation } from "~/lib/settings";

import { type Given, stateWith } from "../lens/testing";
import { drawOnDevice } from "./draw";
import { layoutOf } from "./mosfet";

const DESKTOP = [936, 232] as const;
const PHONE = [326, 130] as const;

const isVoltage = ({ text }: { text: string }) => /^(U_D|ψ_s$)/.test(text);

/** The arrows with their names, in the order in which they are drawn */
function voltagesIn(
  simulation: Simulation,
  given: Given,
  [width, height]: readonly [number, number] = DESKTOP,
) {
  const state = stateWith(simulation, given);
  const { paper, drawn } = recording(width, height);
  drawOnDevice(paper, { state, head: null, language: "de" });
  const { texts, lines } = drawn();
  const names = texts.filter(isVoltage);
  const tips = drawn().areas.filter(({ colour }) => colour === "foreground");
  const lowestTip = Math.max(...tips.map(({ box }) => box[3]));
  const arrows = lines
    .filter((line) => line.colour === "foreground" && line.width === 1.5)
    .map(({ ways: [[from, to]] }) => ({ from, to }));
  expect(arrows).toHaveLength(names.length);
  return { state, names, arrows, lowestTip };
}

/** -1: to the left or up */
const directionsOf = (simulation: Simulation, given: Given) =>
  voltagesIn(simulation, given).arrows.map(({ from, to }) =>
    Math.sign(to[0] - from[0] || to[1] - from[1]),
  );

describe("The voltage across a depletion zone", () => {
  it("points from the n to the p side", () => {
    expect(directionsOf("junction", {})).toEqual([-1]);
    expect(directionsOf("junction", { metal: true })).toEqual([-1]);
    expect(directionsOf("bipolar", {})).toEqual([1, -1]);
    expect(directionsOf("bipolar", { type: "pnp" })).toEqual([-1, 1]);
    // The first is that under the gate, which counts from the surface on.
    expect(directionsOf("mosfet", {})).toEqual([1, 1, 1]);
    expect(directionsOf("mosfet", { type: "pfet" })).toEqual([1, -1, -1]);
  });

  it.each<[Simulation, Given]>([
    ["junction", {}],
    ["junction", { U: -10 }],
    ["bipolar", {}],
    ["bipolar", { UBE: -3, UCE: 8 }],
  ])("leads over its zone: %s, %o", (simulation, given) => {
    const { state, arrows } = voltagesIn(simulation, given);
    const zones = placesOf(state).regions.filter(
      ({ kind }) => kind === "depletion",
    );
    expect(arrows).toHaveLength(zones.length);
    for (const [i, { u0, u1 }] of zones.entries()) {
      const xs = [arrows[i].from[0], arrows[i].to[0]];
      expect(Math.min(...xs)).toBeLessThanOrEqual(u0 * DESKTOP[0]);
      expect(Math.max(...xs)).toBeGreaterThanOrEqual(u1 * DESKTOP[0]);
    }
  });

  it("has the names of the lecture notes, with the signs that are shown (p. 122, 187)", () => {
    const namesOf = (simulation: Simulation, given: Given) =>
      voltagesIn(simulation, given).names.map(({ text }) => text);
    expect(namesOf("junction", {})).toEqual(["U_D − U"]);
    expect(namesOf("bipolar", {})).toEqual(["U_DBE − U_BE", "U_DBC − U_BC"]);
    expect(namesOf("bipolar", { type: "pnp" })).toEqual([
      "U_DBE + U_BE",
      "U_DBC + U_BC",
    ]);
    expect(namesOf("mosfet", {})).toEqual(["ψ_s", "U_D − U_BS", "U_D − U_BD"]);
    expect(namesOf("crystal", { U: 5 })).toEqual([]);
  });

  it("is in the middle of a junction with room for the name of the effect above it", () => {
    const [{ from, to }] = voltagesIn("junction", {}).arrows;
    expect([from[1], to[1]]).toEqual([DESKTOP[1] / 2, DESKTOP[1] / 2]);
  });

  it("is not there under the gate without a depletion zone", () => {
    const { names } = voltagesIn("mosfet", { UGS: -2, UDS: 0 });
    expect(names.map(({ text }) => text)).not.toContain("ψ_s");
  });

  it("is there under the gate with a depletion zone, also at the ends of the channel", () => {
    for (const cut of [0, 1]) {
      const { names } = voltagesIn("mosfet", { UGS: 1, UDS: 3, cut });
      expect(names.map(({ text }) => text)).toContain("ψ_s");
    }
  });

  it.fails.each<Given>([
    { UGS: -2, UDS: 0, cut: 0 },
    { UGS: -2, UDS: 0, cut: 1 },
    { UGS: -2, UDS: 3, cut: 1 },
  ])(
    "is not there in accumulation at an end of the channel, beside the zone of source or drain: %o",
    (given) => {
      const { state, names } = voltagesIn("mosfet", given);
      const { along, settings } = state as StateOf["mosfet"];
      expect(along([settings.cut]).zone[0]).toBe(0);
      expect(names.map(({ text }) => text)).not.toContain("ψ_s");
    },
  );

  it("leads down from the gate to below its zone", () => {
    const { state, arrows, lowestTip } = voltagesIn("mosfet", { UDS: 0 });
    const [width, height] = DESKTOP;
    const { surface, zone } = layoutOf(state as StateOf["mosfet"], {
      width,
      height,
    });
    expect(arrows[0].from[1]).toBeCloseTo(surface, 6);
    expect(lowestTip).toBeGreaterThan(zone[0][2][1]);
  });

  it.fails("has its tip in the device, however deep its zone is", () => {
    const deep = { NA: 1e16, UGS: 3, UDS: 5, UBS: 0, cut: 0.95 };
    for (const size of [DESKTOP, PHONE])
      expect(voltagesIn("mosfet", deep, size).lowestTip).toBeLessThanOrEqual(
        size[1],
      );
  });

  it.each<[Simulation, Given]>([
    ["junction", {}],
    ["bipolar", {}],
    ["bipolar", { UBE: 0.7, UCE: 0.1 }],
    ["bipolar", { WB: 0.05e-4, UBE: 0, UCE: 0 }],
    ["bipolar", { NB: 1e16, WB: 0.2e-4, UBE: 0, UCE: 10 }],
    ["mosfet", {}],
    ["mosfet", { cut: 0 }],
    ["mosfet", { cut: 1 }],
  ])(
    "has its name whole in the device and beside the others: %s, %o",
    (simulation, given) => {
      for (const size of [DESKTOP, PHONE]) {
        const { names } = voltagesIn(simulation, given, size);
        expect(names.length).toBeGreaterThan(0);
        for (const [i, { x0, x1, y }] of names.entries()) {
          expect(x0).toBeGreaterThanOrEqual(0);
          expect(x1).toBeLessThanOrEqual(size[0]);
          for (const other of names.slice(i + 1))
            expect(
              x1 <= other.x0 || other.x1 <= x0 || Math.abs(y - other.y) > 12,
            ).toBe(true);
        }
      }
    },
  );
});
