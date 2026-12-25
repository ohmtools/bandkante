import { describe, test } from "vitest";

import { expectClose, reference } from "../../../test/reference";
import { type Given, solved } from "./testing";

type Curves = Record<
  "x" | "n" | "p" | "WL" | "WV" | "WFn" | "WFp" | "E" | "phi" | "rho",
  (number | null)[]
>;

/** x has nine digits, and the zone in the highly doped side is not much wider than the tenth. */
const ROUNDING = 5e-11;

describe("profiles", () => {
  const { cases } = reference<Given, Curves>("junction-profiles");

  test.each(cases)("$name", ({ given, expected, tolerance }) => {
    const { rho, ...curves } = expected;
    const x = expected.x as number[];
    const state = solved(given);
    const at = (shift: number) =>
      state.profile(x.map((place) => place + shift));
    const [before, profile, behind] = [-ROUNDING, 0, ROUNDING].map(at);
    const largest = Math.max(...expected.E.map((E) => Math.abs(E!)));

    for (const name of [
      "n",
      "p",
      "WL",
      "WV",
      "WFn",
      "WFp",
      "E",
      "phi",
    ] as const)
      x.forEach((_, i) => {
        const value = profile[name][i];
        const isDensity = name === "n" || name === "p";
        const floor = name === "E" ? tolerance! * largest : tolerance!;
        const spread = Math.abs(behind[name][i] - before[name][i]) || 0;
        expectClose(
          Number.isNaN(value) ? null : value,
          curves[name][i],
          isDensity ? tolerance! : 0,
          isDensity ? spread : floor + spread,
          `${name} at ${x[i]}`,
        );
      });
    const charge = x.map(
      (place) =>
        state.blocks.find(({ from, to }) => from <= place && place <= to)
          ?.rho ?? 0,
    );
    expectClose(charge, rho, tolerance!, 1e-15, "rho");
  });
});
