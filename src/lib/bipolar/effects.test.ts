import { expect, it } from "vitest";

import { limitOf } from "~/lib/limits";
import effects from "~/lib/texts/effects.json";
import guide from "~/lib/texts/guide.json";

import { bipolar } from ".";
import { type Given, solved } from "./testing";

const hintsIn = (given: Given) => bipolar.hints(solved(given));

it("lowCurrent comes first at a low current, but not where only the avalanche turns j_B", () => {
  for (const UBE of [0.1, 0.3]) expect(hintsIn({ UBE })[0]).toBe("lowCurrent");
  const reversed = { NB: 5e17, NC: 5e17, UCE: 6.1 };
  expect(solved(reversed).case).toBe("active");
  expect(solved(reversed).values.jB).toBeLessThan(0);
  expect(hintsIn(reversed)).not.toContain("lowCurrent");
});

it("emitterDoping speaks of the doping alone, not of what else lowers γ", () => {
  for (const given of [{ UBE: 0.3 }, { UCE: 0 }] satisfies Given[])
    for (const other of [{}, { NE: 1e20 }, { type: "pnp" }] satisfies Given[])
      expect(hintsIn({ ...given, ...other })).not.toContain("emitterDoping");
  expect(hintsIn({ NE: 1e17, NB: 1e17 })).toContain("emitterDoping");
  // Doped a hundred times as highly as the base, with γ below 0.9 all the same
  for (const given of [
    { type: "pnp", UBE: 0.9, WE: 1e-5 },
    { WE: 1e-5, WB: 2e-3 },
  ] satisfies Given[]) {
    const { settings, values, jInjected } = solved(given);
    expect(settings.NE).toBeGreaterThanOrEqual(100 * settings.NB);
    expect(jInjected / (jInjected + values.jpE!)).toBeLessThan(0.9);
    expect(hintsIn(given)).not.toContain("emitterDoping");
  }
});

it("says that B falls again at high currents only where it does", () => {
  const given = { NB: 3e15, WB: 3e-4, tau0: 1e-7, UCE: 5 };
  const BAt = (UBE: number) => {
    const { B } = solved({ ...given, UBE }).values;
    return B!;
  };
  for (const UBE of [0.58, 0.6, 0.62, 0.64]) {
    expect(BAt(UBE + 0.001)).toBeGreaterThan(BAt(UBE));
    expect(hintsIn({ ...given, UBE }), `at ${UBE} V`).not.toContain(
      "highCurrent",
    );
  }
});

it("a base that is not doped more than the collector tells of the Early effect on the card", () => {
  for (const given of [{ NC: 1e17 }, { NC: 1e18 }, { NB: 3e15, WB: 3e-4 }])
    expect(bipolar.hintsOnCard(solved(given))).toContain("earlyStrong");
});

it("every step of the guide shows what it is about, and is allowed", () => {
  const known = Object.entries(effects.bipolar);
  // Its chart is what the step is about.
  const steps = guide.bipolar.filter(({ key }) => key !== "fastSlow");
  for (const { key, set, effect } of steps) {
    const state = solved(set as Given);
    expect(bipolar.limits(state), key).toEqual([]);
    if (!effect) continue;
    const names = known
      .filter(([, entry]) => "id" in entry && entry.id === effect)
      .map(([name]) => name);
    const shown = [state.case, ...bipolar.hintsOnCard(state)];
    expect(
      shown.some((name) => names.includes(name)),
      `${key}: ${shown.join()}`,
    ).toBe(true);
  }
});

it("earlyWeak only where the collector has room for its zone to grow into", () => {
  const thin = { WC: 1e-5 };
  const [near, far] = [5, 10].map((UCE) => solved({ ...thin, UCE }).regions[3]);
  expect(far.to).toBe(near.to);
  expect(far.from).toBeLessThan(near.from);
  expect(hintsIn({})).toContain("earlyWeak");
  expect(hintsIn(thin)).not.toContain("earlyWeak");
});

it("says that B falls at high currents wherever it clearly does, also in a highly doped or thin base (p. 218)", () => {
  for (const [given, peak, UBE] of [
    [{}, 0.765, 0.815],
    [{ NB: 5e17 }, 0.825, 0.9],
    [{ NB: 1e18 }, 0.85, 0.925],
  ] as const) {
    const [most, now] = [peak, UBE].map((at) => solved({ ...given, UBE: at }));
    expect(limitOf("bipolar", now.settings, now.constants)).toBeUndefined();
    expect(now.values.B! / most.values.B!).toBeLessThan(0.9);
    expect(hintsIn({ ...given, UBE }), JSON.stringify(given)).toContain(
      "highCurrent",
    );
  }
});

it("blames no strong injection where the base only gets wider with its junction's zone (p. 201, 218)", () => {
  for (const given of [
    { WB: 1.2e-5 },
    { type: "pnp", WB: 1e-5, UBE: 0.7 },
  ] satisfies Given[]) {
    const { settings, values, beta0, case: shown } = solved(given);
    expect(shown).toBe("active");
    expect(beta0).toBeLessThan(0.95 * values.B!);
    expect(values.nEdge / settings.NB).toBeLessThan(0.02);
    expect(hintsIn(given)).not.toContain("highCurrent");
  }
});
