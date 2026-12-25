import { it } from "vitest";

import { expectClose } from "../../../test/reference";
import { bipolar } from ".";
import { casesOf } from "./testing";

interface Block {
  x0: number;
  x1: number;
  rho: number;
  E0: number;
  E1: number;
}

type Curve = "n" | "p" | "WL" | "WFn" | "WFp" | "E";

interface Expected extends Record<Curve, number[]> {
  edges: number[];
  x: number[];
  blocks: Block[];
}

it.each(casesOf<Expected>("bipolar-profiles"))(
  "$name",
  ({ settings, constants, expected, tolerance }) => {
    const { regions, blocks, profile } = bipolar.solve(settings, constants);
    const { x, edges } = expected;
    const ends = regions.slice(0, -1).map(({ to }) => to);
    expectClose(ends, edges, tolerance);
    const actual = blocks.map(({ from, to, rho, fieldFrom, fieldTo }) => ({
      x0: from,
      x1: to,
      rho,
      E0: fieldFrom,
      E1: fieldTo,
    }));
    expectClose(actual, expected.blocks, tolerance, 1e-3);

    const at = profile(x);
    for (const name of ["n", "p"] as const) {
      const there = (_: number, i: number) => expected[name][i] > 1e-3;
      expectClose(
        [...at[name]].filter(there),
        expected[name].filter(there),
        tolerance,
        0,
        name,
      );
    }
    for (const name of ["WL", "WFn", "WFp", "E"] as const) {
      const span = Math.max(...expected[name]) - Math.min(...expected[name]);
      const room = tolerance * Math.max(span, 0.1);
      expectClose([...at[name]], expected[name], 0, room, name);
    }
  },
);
