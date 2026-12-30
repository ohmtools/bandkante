import { describe, expect, it, vi } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";
import { placesOf } from "~/lib/places";
import type { SettingsOf, Simulation } from "~/lib/settings";

import {
  type Carrier,
  dotScale,
  type Flash,
  particlesAt,
  swarmAfter,
  swarmOf,
} from "./index";
import { currentsOf } from "./currents";
import { groupsOf } from "./standing";
import { watched } from "./testing";

// The rules do not ask how fine the picture is, and every dot is compared with every other one.
vi.mock("./finer", () => ({ FINER: 1, numberOf: Math.ceil }));

type Given<S extends Simulation> = Partial<SettingsOf[S]>;

const solved = <S extends Simulation>(simulation: S, given: Given<S> = {}) =>
  DEVICES[simulation].solve(
    { ...INITIAL[simulation], ...given },
    DEFAULTS,
  ) as State;

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** Whole numbers in the groups of a device */
const numbersOf = (state: State) =>
  groupsOf(state).map(({ count }) => Math.ceil(count));

const UNDOPED = { ND: 0, NA: 0 };

describe("where carriers stand", () => {
  it.each<[Simulation, object[]]>([
    ["crystal", [{ T: 450 }, { T: 700 }, { T: 600 }]],
    ["bipolar", [{ UBE: 0 }, { UCE: 0.1 }, { UBE: 0.7, WB: 1e-3 }]],
    ["mosfet", [{ UGS: -2 }, { UGS: 2 }, { UGS: -1 }]],
  ])(
    "in the %s there are as many as in a fresh picture 8 s after the last change",
    (simulation, changes) => {
      const watch = watched(simulation);
      for (const patch of changes) watch.wait(0.7).change(patch);
      watch.wait(8);
      const { end } = watch.now().change;
      const numberIn = (carriers: readonly Carrier[], kind: Carrier["kind"]) =>
        carriers.filter((one) => one.kind === kind).length;
      const fresh = particlesAt(swarmOf(end), 0, end).carriers;
      for (const kind of ["electron", "hole"] as const)
        expect(
          Math.abs(
            numberIn(watch.particles().carriers, kind) - numberIn(fresh, kind),
          ),
        ).toBeLessThanOrEqual(3);
    },
  );

  it("nowhere in the bar is a hole between them, for every number", () => {
    const numbers = new Set<number>();
    for (let decade = 8.7; decade < 33; decade += 0.2) {
      const state = solved("crystal", { ND: 10 ** decade, NA: 0 });
      const places = particlesAt(swarmOf(state), 0, state)
        .carriers.filter(({ kind }) => kind === "electron")
        .map(({ u }) => u)
        .toSorted((a, b) => a - b);
      const gaps = places.slice(1).map((u, i) => u - places[i]);
      expect(Math.max(0, ...gaps)).toBeLessThan(2.5 / places.length);
      numbers.add(places.length);
    }
    expect(numbers.size).toBeGreaterThan(20);
  });

  it("their number times the scale is the density in the middle of the region", () => {
    const state = solved("crystal", { ND: 1e16, NA: 0 }) as Exclude<
      State,
      { simulation: "mosfet" }
    >;
    const [electrons, holes] = groupsOf(state);
    const { n0, p0 } = state.values as Record<string, number>;
    const scale = dotScale(state);
    expect((scale.electron! * electrons.count) / n0).toBeCloseTo(1, 9);
    expect((scale.hole! * holes.count) / p0).toBeCloseTo(1, 9);
  });

  it("no hole stands or passes left of the edge of a metal", () => {
    const watch = watched("junction", { metal: true, light: 1, lamp: 0.42 });
    const expectOutside = ({ carriers }: { carriers: readonly Carrier[] }) => {
      const holes = carriers.filter(({ kind }) => kind === "hole");
      expect(holes.length).toBeGreaterThan(0);
      for (const { u } of holes) expect(u).toBeGreaterThanOrEqual(0.42 - 1e-9);
    };
    for (const U of [0.3, -5, 0]) watch.change({ U }).wait(2, expectOutside);
  });

  it("where the base has no width everybody still has a place", () => {
    const watch = watched("bipolar");
    for (const patch of [{ WB: 5e-6, UCE: 9 }, { WB: 1e-4 }])
      watch.change(patch).wait(3, ({ carriers }) => {
        for (const { u, v } of carriers)
          expect(Number.isFinite(u + v)).toBe(true);
      });
  });
});

describe("how carriers of the bar come and go", () => {
  const minoritiesOf = (state: State) => Math.min(...numbersOf(state));

  it.each<Given<"crystal">>([
    { ND: 1e16, NA: 1e15 },
    { ND: 0, NA: 1e15 },
    { ND: 1e15, NA: 0, U: 5 },
    { ...UNDOPED, U: 5 },
  ])(
    "heating %o creates as many pairs as there are more minorities, and cooling lets as many recombine",
    (given) => {
      const watch = watched("crystal", { ...given, T: 300 });
      const cold = minoritiesOf(watch.now().change.end);
      const moreCreated = () =>
        watch.count.generation - watch.count.recombination;
      watch.change({ T: 800 }).wait(5);
      const more = minoritiesOf(watch.now().change.end) - cold;
      expect(more).toBeGreaterThan(3);
      // A field carries single minorities to the contact, and some are just on their way to each other.
      expect(Math.abs(moreCreated() - more)).toBeLessThanOrEqual(2);
      watch.change({ T: 300 }).wait(5);
      expect(Math.abs(moreCreated())).toBeLessThanOrEqual(2);
    },
  );

  it("impurities give their electrons without a flash: they fade in where they are", () => {
    const watch = watched("crystal", { ND: 1e15, NA: 0, T: 30 });
    const [few] = numbersOf(watch.now().change.end);
    let faint = 0;
    watch.change({ T: 60 }).wait(5, ({ carriers }) => {
      faint += carriers.filter(({ opacity }) => opacity < 1).length;
    });
    expect(numbersOf(watch.now().change.end)[0]).toBeGreaterThan(few);
    expect(faint).toBeGreaterThan(0);
  });

  it("changes in the pause and the way back leave nothing to remember", () => {
    const watch = watched("crystal", { ...UNDOPED, T: 500 }).wait(1);
    const before = watch.now().swarm;
    for (let i = 0; i < 20; i++) watch.change({ T: i % 2 ? 300 : 800 - i });
    watch.change({ T: 500 });
    expect(watch.now().swarm).toEqual(before);
  });

  it("pairs come while a slider is dragged", () => {
    const watch = watched("crystal", { ...UNDOPED, T: 300 });
    for (let i = 1; i <= 100; i++) watch.change({ T: 300 + 5 * i }).wait(0.03);
    const { generation, recombination } = watch.count;
    expect(generation - recombination).toBeGreaterThan(3);
  });
});

it.each<[Simulation, object, object]>([
  ["crystal", { ...UNDOPED, T: 400, U: 5 }, { ...UNDOPED, T: 700, U: -5 }],
  ["junction", { U: 0.6 }, { U: -5 }],
])(
  "in the %s a change alters nothing of the last minute, and what was before is forgotten",
  (simulation, one, other) => {
    const states = [one, other].map((given) => solved(simulation, given));
    let swarm = swarmOf(states[0]);
    const sizes: number[] = [];
    for (let i = 1; i <= 80; i++) {
      const time = 2.7 * i;
      swarm = swarmAfter(swarm, states[1 - (i % 2)], time);
      const next = swarmAfter(swarm, states[i % 2], time + 0.4);
      for (const back of [0, 0.4, 1.3, 7, 30, 55]) {
        const at = Math.max(0, time - back);
        expect(particlesAt(next, at, states[0])).toEqual(
          particlesAt(swarm, at, states[0]),
        );
      }
      swarm = next;
      sizes.push(JSON.stringify(swarm).length);
    }
    expect(sizes[79]).toBeLessThan(1.1 * sizes[39]);
  },
);

it.each<[Simulation, object, object]>([
  ["junction", { T: 250 }, { T: 600 }],
  ["mosfet", { UGS: -3 }, { UGS: 3 }],
])(
  "in the %s a slider moved to and fro for minutes leaves no more to remember than for one",
  (simulation, one, other) => {
    const states = [one, other].map((given) => solved(simulation, given));
    let swarm = swarmOf(states[0]);
    const sizeAfter = (minutes: number, from = 0) => {
      for (let time = from * 60; time < minutes * 60; time += 0.4)
        swarm = swarmAfter(swarm, states[Math.round(time / 0.4) % 2], time);
      return JSON.stringify(swarm).length;
    };
    const size = sizeAfter(2);
    expect(sizeAfter(6, 2)).toBeLessThan(1.2 * size);
  },
);

/** All flashes of a steady state within some time */
function flashesOf(state: State, seconds = 200) {
  let swarm = swarmOf(state);
  const flashes: Flash[] = [];
  for (let time = 0; time < seconds; time += 0.5) {
    swarm = swarmAfter(swarm, state, time);
    flashes.push(...particlesAt(swarm, time, state).flashes);
  }
  return flashes;
}

describe("where pairs come into being and recombine", () => {
  it.each([
    ["right", { ND: 1e16, NA: 0 }, 1],
    ["left", { ND: 0, NA: 1e16 }, -1],
  ])(
    "pairs of the light recombine on the %s of the lamp in %o",
    (_, doping, side) => {
      const light = { light: 1, lamp: 0.5, U: 5 };
      const dark = solved("crystal", { ...doping, light: 0, U: 5 });
      const lit = solved("crystal", { ...doping, ...light });
      const pairs = (state: State) =>
        flashesOf(state).filter(({ kind }) => kind === "recombination");
      expect(pairs(lit).length).toBeGreaterThan(5 * pairs(dark).length);
      const off = mean(pairs(lit).map(({ u }) => u)) - 0.5;
      expect(off * side).toBeGreaterThan(0.05);
    },
  );

  it.each<[string, Given<"bipolar">, number | null]>([
    ["active operation in the collector's", { UBE: 0.65, UCE: 5 }, 3],
    ["inverse operation in the emitter's", { UBE: -1, UCE: -1.65 }, 1],
    [
      "inverse operation nowhere if the emitter's does not block",
      { UBE: 0.1, UCE: -0.55 },
      null,
    ],
  ])("pairs are created in %s zone", (_, given, zone) => {
    const state = solved("bipolar", given);
    const created = flashesOf(state).filter(
      ({ kind }) => kind === "generation",
    );
    if (zone === null) return expect(created).toEqual([]);
    expect(created.length).toBeGreaterThan(3);
    const { u0, u1 } = placesOf(state).regions[zone];
    for (const { u } of created) {
      expect(u).toBeGreaterThan(u0);
      expect(u).toBeLessThan(u1);
    }
  });

  it.each([0, 1])(
    "no field carries the pairs of a lamp at %d beyond the end of the bar",
    (lamp) => {
      for (const U of [-50, 50])
        for (const { u } of flashesOf(solved("crystal", { light: 1, lamp, U })))
          expect(Math.abs(u - 0.5)).toBeLessThanOrEqual(0.5);
    },
  );

  it.each<[Flash["kind"], Given<"mosfet">]>([
    ["generation", { UDS: 5, T: 450, NA: 1e15 }],
    ["recombination", { UGS: -1, UDS: -0.6 }],
  ])("the diode at the drain has only pairs of %s for %o", (kind, given) => {
    const flashes = flashesOf(solved("mosfet", given));
    expect(new Set(flashes.map(({ kind }) => kind))).toEqual(new Set([kind]));
    for (const { u } of flashes) expect(u).toBeGreaterThan(0.83);
  });

  it("when nothing flows any more the base empties", () => {
    const watch = watched("bipolar", { UBE: 0.7 });
    const inBase = () => {
      const { u0, u1 } = placesOf(watch.now().change.end).regions[2];
      return watch
        .particles()
        .carriers.filter(
          ({ kind, u }) => kind === "electron" && u > u0 && u < u1,
        ).length;
    };
    expect(inBase()).toBeGreaterThan(1);
    expect(watch.change({ UBE: 0, UCE: 0 }).wait(8) && inBase()).toBeLessThan(
      3,
    );
  });
});

it("in cut-off the pairs that carry the reverse current are created in the zone of the collector", () => {
  const state = solved("bipolar", { UBE: -1, UCE: 5 });
  const { jB, jC } = state.values as Record<string, number>;
  expect(state.case).toBe("cutoff");
  expect(jC).toBeGreaterThan(1e-8);
  expect(jB).toBeLessThan(-1e-8);
  const flowing = currentsOf(state).filter(({ count }) => count > 0);
  expect(flowing.map(({ name }) => name)).toContain(
    "generation at the blocking junction",
  );
});

it("without U_DS as many pairs recombine at the source of a MOSFET as at its drain", () => {
  const state = solved("mosfet", { UDS: 0, UBS: 0.5 });
  const { IBD } = state.values as Record<string, number>;
  expect(state).toHaveProperty("IBS", IBD);
  const countAt = (end: string) =>
    currentsOf(state).find(({ name }) => name === `${end} diode forward`)!
      .count;
  expect(countAt("drain")).toBeGreaterThan(1);
  expect(countAt("source")).toBeCloseTo(countAt("drain"), 6);
});
