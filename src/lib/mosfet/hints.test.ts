import { describe, expect, it } from "vitest";

import effects from "~/lib/texts/effects.json";
import guide from "~/lib/texts/guide.json";

import { mosfet } from ".";
import { type Given, solved } from "./testing";

const hintsOf = (given: Given) => mosfet.hints(solved(given));

describe("the depletion type", () => {
  it.each<Given>([
    { NA: 1e15, T: 400 },
    { NA: 1e15, T: 450, NK: 1e15 },
  ])("is not blamed on the channel doping for %o", (given) => {
    expect(solved(given).values.Uth).toBeLessThan(0);
    expect(hintsOf(given)).not.toContain("depletionType");
  });

  it.each<Given>([
    { NK: 1e18 },
    { NK: 1e18, T: 450 },
    { NK: 1e18, type: "pfet" },
    { NK: 1e18, UDS: -0.4 },
  ])("is named for %o", (given) => {
    expect(hintsOf(given)).toContain("depletionType");
  });
});

describe("every step of the guide shows what it is about", () => {
  const kinds = new Map(
    Object.entries(effects.mosfet).map(([key, effect]) => [
      key,
      "kind" in effect ? effect.kind : "",
    ]),
  );
  const kindOf = (key: string) => kinds.get(key) ?? "";
  const steps = guide.mosfet.filter(({ key }) =>
    ["case", "hint"].includes(kindOf(key)),
  );

  it.each(steps)("$key", ({ key, set }) => {
    const state = solved(set as Given);
    if (kindOf(key) === "case") expect(state.case).toBe(key);
    else expect(mosfet.hintsOnCard(state)).toContain(key);
    expect(mosfet.limits(state)).toEqual([]);
  });
});
