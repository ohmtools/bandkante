import { describe, expect, it } from "vitest";

import type { Simulation } from "~/lib/settings";

import { expectClose, reference } from "../../../test/reference";
import { stateWith } from "../lens/testing";
import { currentsIn, speedOf, type Stage, wiresOf } from "./ways";

const { cases } = reference<
  Omit<Stage, "width"> & { stage: number; j: number[] },
  { current: string; way: [number, number][] }[] | number[],
  { sim?: Simulation }
>("pictures-places");

/** Which current of the devices each of the sources carries */
const CURRENTS: Record<string, string | null> = {
  j: "whole",
  jE: "whole",
  IS: "whole",
  jB: "left",
  IB: "left",
  jC: "right",
  ID: "right",
  none: null,
};

describe("Wires", () => {
  it.each(cases.filter(({ name }) => name.startsWith("wires of")))(
    "$name",
    ({ sim, given, expected, tolerance }) => {
      const wires = wiresOf(sim!, { ...given, width: given.stage });
      const wished = expected as { current: string; way: [number, number][] }[];
      expect(wires.map(({ current }) => current)).toEqual(
        wished.map(({ current }) => CURRENTS[current]),
      );
      wires.forEach(({ way }, i) =>
        expectClose(way, wished[i].way, tolerance!),
      );
    },
  );

  it("run faster with more current", () => {
    const { given, expected, tolerance } = cases.find(({ name }) =>
      name.startsWith("speed of"),
    )!;
    expectClose(given.j.map(speedOf), expected as number[], tolerance!);
  });

  it("carry in sum what leaves the emitter or the source, the other way round for pnp and pFET", () => {
    for (const type of ["npn", "pnp"] as const) {
      const state = stateWith("bipolar", { type });
      const { left, right, whole } = currentsIn(state);
      expect(left + right).toBeCloseTo(whole, 10);
      expect(Math.abs(whole)).toBeCloseTo(state.values.jE!, 6);
      expect(Math.sign(whole)).toBe(type === "npn" ? 1 : -1);
    }
    const { left, right, whole } = currentsIn(
      stateWith("mosfet", { UBS: 0.7 }),
    );
    expect(left).toBeGreaterThan(1e-9);
    expect(left + right).toBe(whole);
  });
});
