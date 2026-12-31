import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { solved } from "~/lib/devices";
import { type Patch, settingsWith } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import { CHANNEL, DRAIN, SOURCE } from "./cells";
import { numberOf } from "./finer";
import { gasAfter, gasOf } from "./gas";
import type { Mote } from "./motes";
import type { Kind } from "./spot";
import { groupsOf } from "./standing";

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** A minute of a steady state, step by step */
function minuteOf(simulation: Simulation, given: Patch) {
  const state = solved(simulation, settingsWith(simulation, given), DEFAULTS);
  return { state, steps: gasAfter(gasOf(state), state, 60) };
}

/** So many of a kind come out of a cell into another one. */
function comingOf(
  steps: readonly { motes: readonly Mote[] }[],
  kind: Kind,
  into: number,
) {
  let count = 0;
  steps.slice(1).forEach(({ motes }, i) => {
    const before = new Map(steps[i].motes.map((one) => [one.id, one]));
    for (const { id, kind: its, cell } of motes) {
      const was = before.get(id);
      if (its === kind && cell === into && was && was.cell !== into) count++;
    }
  });
  return count;
}

/** The charge that passes into a cell, in elementary charges: the current at its edge */
function chargeInto(
  steps: readonly { motes: readonly Mote[] }[],
  cell: number,
) {
  const back = steps.toReversed();
  const net = (kind: Kind) =>
    comingOf(steps, kind, cell) - comingOf(back, kind, cell);
  return net("hole") - net("electron");
}

describe("with a current the majorities stay as many as without, everywhere", () => {
  it.each<[Simulation, Patch]>([
    ["crystal", { U: 5 }],
    ["bipolar", {}],
    ["bipolar", { type: "pnp" }],
    ["bipolar", { UBE: -1, UCE: -1.65 }],
    ["mosfet", { UGS: 1.5 }],
    ["mosfet", { type: "pfet", UGS: 1.5 }],
    ["mosfet", { UGS: 0, UDS: -0.7 }],
  ])("%s %o", (simulation, given) => {
    const { state, steps } = minuteOf(simulation, given);
    for (const { cell, kind, count, isStored } of groupsOf(state)) {
      if (isStored) continue;
      const numbers = steps.map(
        ({ motes }) =>
          motes.filter((one) => one.cell === cell && one.kind === kind).length,
      );
      expect(Math.abs(mean(numbers) - numberOf(count))).toBeLessThanOrEqual(
        0.2 * numberOf(count),
      );
    }
  });
});

describe("the transistor", () => {
  it("nearly all that come into the base go on to the collector", () => {
    const { steps } = minuteOf("bipolar", {});
    const injected = comingOf(steps, "electron", 2);
    expect(injected).toBeGreaterThan(300);
    expect(comingOf(steps, "electron", 4) / injected).toBeGreaterThan(0.9);
  });

  it("without voltages now and then one crosses each junction, as many in both directions", () => {
    const { steps } = minuteOf("bipolar", { UBE: 0, UCE: 0 });
    const ways = [0, 4].map((cell) => comingOf(steps, "electron", cell));
    const back = comingOf(steps, "electron", 2);
    for (const way of ways) expect(way).toBeGreaterThan(5);
    expect(Math.abs(ways[0] + ways[1] - back)).toBeLessThanOrEqual(2);
  });
});

describe("the MOSFET", () => {
  /** Where the electrons of the channel are, on average: 0 at the source */
  const middleOf = (given: Patch) =>
    mean(
      minuteOf("mosfet", given).steps.flatMap(({ motes }) =>
        motes
          .filter(({ cell, kind }) => cell === CHANNEL && kind === "electron")
          .map(({ x0 }) => x0),
      ),
    );

  it("there is a channel also without a current, evenly from source to drain; with one it thins out", () => {
    expect(middleOf({ UGS: 1.5, UDS: 0 })).toBeCloseTo(0.5, 1);
    expect(middleOf({ UGS: 1.5, UDS: 5 })).toBeLessThan(0.45);
  });

  it("more gate voltage brings more electrons, and below the threshold hardly one is there", () => {
    const [off, on, more] = [-1, 0.5, 3].map(
      (UGS) =>
        groupsOf(minuteOf("mosfet", { UGS, UDS: 0 }).state).find(
          ({ cell }) => cell === CHANNEL,
        )!.count,
    );
    expect(off).toBe(0);
    expect(on).toBeGreaterThan(0);
    expect(more).toBeGreaterThan(2 * on);
  });

  it.each([
    ["the drain", { UGS: 1.5, UDS: 1 }, DRAIN, SOURCE],
    ["the source with a negative U_DS", { UGS: 1.5, UDS: -0.3 }, SOURCE, DRAIN],
  ])("the electrons of the channel come out at %s", (_, given, to, from) => {
    const { steps } = minuteOf("mosfet", given);
    expect(comingOf(steps, "electron", to)).toBeGreaterThan(50);
    expect(comingOf(steps, "electron", from)).toBeLessThanOrEqual(2);
  });
});

it("the light adds pairs, and drives nobody else away from them", () => {
  const { state, steps } = minuteOf("crystal", { light: 1 });
  const electrons = steps.flatMap(({ motes }) =>
    motes.filter(({ kind }) => kind === "electron"),
  );
  const others = electrons.filter(({ task }) => !task);
  expect(electrons.length).toBeGreaterThan(1.3 * others.length);
  const inTheMiddle = others.filter(({ x0 }) => Math.abs(x0 - 0.5) < 0.1);
  expect(inTheMiddle.length / others.length).toBeCloseTo(0.2, 1);
  expect(others.length / steps.length).toBeCloseTo(
    numberOf(groupsOf(state)[0].count),
    0,
  );
});

it("in the bar a field moves electrons and holes against each other", () => {
  const { steps } = minuteOf("crystal", { ND: 0, NA: 0, T: 500, U: 5 });
  const speedOf = (kind: Kind) =>
    mean(
      steps.flatMap(({ motes }) =>
        motes
          .filter((one) => !one.task && one.kind === kind)
          .map(({ x0, x1 }) => x1 - x0),
      ),
    );
  expect(speedOf("electron")).toBeLessThan(0);
  expect(speedOf("hole")).toBeGreaterThan(0);
});

describe("the carriers of the junction show the direction of the current", () => {
  const passing = (given: Patch) => {
    const { state, steps } = minuteOf("junction", given);
    const { j } = state.values as Record<string, number>;
    return { j, charge: chargeInto(steps, 2) };
  };

  it("in the dark", () => {
    expect(passing({ U: 0.5 }).charge).toBeGreaterThan(100);
    expect(passing({ U: -1 }).charge).toBeLessThan(0);
    expect(Math.abs(passing({ U: 0 }).charge)).toBeLessThanOrEqual(2);
  });

  it.fails("of a solar cell: backwards, also with a forward voltage", () => {
    const reverse = passing({ light: 1, U: -1 });
    const short = passing({ light: 1, U: 0 });
    expect(short.j / reverse.j).toBeCloseTo(1, 1);
    expect(short.charge).toBeLessThan(reverse.charge / 2);
    for (const U of [0.3, 0.4]) {
      const { j, charge } = passing({ light: 1, U });
      expect(j).toBeLessThan(0);
      expect(charge, `${U} V`).toBeLessThan(0);
    }
  });
});

it.fails(
  "a field pulls the partners of a light pair apart as it moves all others, and without one they stay together",
  () => {
    /** How far the electron is to the right of its hole, on average */
    const apart = (U: number) =>
      mean(
        minuteOf("crystal", { light: 1, U }).steps.flatMap(({ motes }) => {
          const ofLight = new Map(
            motes.filter(({ task }) => task).map((one) => [one.id, one]),
          );
          // The hole of a pair comes right after its electron.
          return [...ofLight.values()].flatMap(({ id, kind, x1 }) => {
            const next = ofLight.get(id + 1);
            return kind === "electron" && next?.kind === "hole"
              ? [x1 - next.x1]
              : [];
          });
        }),
      );
    expect(apart(0)).toBeCloseTo(0, 3);
    expect(apart(5)).toBeLessThan(-0.005);
    expect(apart(-5)).toBeGreaterThan(0.005);
  },
);

describe("in saturation the carriers at the collector show the direction of its current", () => {
  const passing = (UCE: number) => {
    const { state, steps } = minuteOf("bipolar", { UBE: 0.65, UCE });
    const { jC } = state.values as Record<string, number>;
    // What flows into the collector from outside leaves it for the base.
    return { jC, charge: -chargeInto(steps, 4) };
  };

  it("into it while it still collects", () => {
    const { jC, charge } = passing(0.2);
    expect(jC).toBeGreaterThan(0);
    expect(charge).toBeGreaterThan(0);
  });

  it.fails("out of it without U_CE", () => {
    const { jC, charge } = passing(0);
    expect(jC).toBeLessThan(0);
    expect(charge).toBeLessThan(0);
  });
});

it.fails(
  "no electron climbs over the blocked junction of the emitter, however hot the transistor is",
  () => {
    for (const T of [350, 400, 450]) {
      const { steps } = minuteOf("bipolar", { UBE: -1, UCE: 5, T });
      expect(comingOf(steps, "electron", 2), `${T} K`).toBeLessThanOrEqual(2);
    }
  },
);

it.fails.each([0, 1])(
  "nobody leaves the bar beside a lamp at %d and comes back",
  (lamp) => {
    for (const U of [-5, 0, 5]) {
      const places = minuteOf("crystal", { light: 1, lamp, U }).steps.flatMap(
        ({ motes }) => motes.map(({ x1 }) => x1),
      );
      expect(Math.min(...places)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...places)).toBeLessThanOrEqual(1);
    }
  },
);
