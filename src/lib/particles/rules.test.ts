import { describe, expect, it, vi } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";
import { placesOf } from "~/lib/places";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { carriersIn, crowdOf, flashesIn } from "./crowd";
import {
  type Carrier,
  dotScale,
  type Flash,
  particlesAt,
  swarmAfter,
  swarmOf,
} from "./index";
import { flowsOf } from "./flows";
import { seatOf } from "./seat";
import { groupsOf } from "./standing";
import { distance, isStanding, watched } from "./testing";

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
    ["junction", [{ U: 0.6 }, { U: -5, T: 350 }, { U: -1 }]],
    ["bipolar", [{ UBE: 0 }, { UCE: 0.1 }, { UBE: 0.7, WB: 1e-3 }]],
    ["mosfet", [{ UGS: -2 }, { UGS: 2 }, { UGS: -1 }]],
  ])(
    "in the %s they stand as in a fresh picture 5 s after the last change",
    (simulation, changes) => {
      const watch = watched(simulation);
      for (const patch of changes) watch.wait(0.7).change(patch);
      watch.wait(5);
      const { change, swarm, particles } = watch.now();
      const { regions } = placesOf(change.end);
      const at = (carriers: Carrier[]) =>
        carriers
          .map(({ kind, u, v }) => ({ kind, u, v }))
          .toSorted((a, b) => a.u - b.u);
      const now = at(carriersIn(swarm.standing, particles, regions));
      const fresh = at(carriersIn(crowdOf(change.end), particles, regions));
      expect(now).toHaveLength(fresh.length);
      now.forEach(({ kind, u, v }, i) => {
        expect(kind).toBe(fresh[i].kind);
        expect(u).toBeCloseTo(fresh[i].u, 6);
        expect(v).toBeCloseTo(fresh[i].v, 6);
      });
    },
  );

  it("their largest gap is less than twice the mean one, for every number", () => {
    const numbers = new Set<number>();
    for (let decade = 8.7; decade < 33; decade += 0.2) {
      const state = solved("crystal", { ND: 10 ** decade, NA: 0 });
      const places = carriersIn(crowdOf(state), 0, placesOf(state).regions)
        .filter(({ kind }) => kind === "electron")
        .map(({ u }) => u)
        .toSorted((a, b) => a - b);
      const [n, jitter] = [places.length, 0.012];
      const gaps = places.slice(1).map((u, i) => u - places[i]);
      expect(Math.max(0, ...gaps)).toBeLessThan(2 / n + jitter);
      numbers.add(n);
    }
    expect(numbers.size).toBeGreaterThan(30);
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

  it("in a region without any width they stand at its place", () => {
    const [group] = groupsOf(solved("bipolar"));
    const { u } = seatOf(group, 0, 0, { u0: 0.4, u1: 0.4 }, 0);
    expect(u).toBe(0.4);
  });

  it("no majority stands outside its region, not while charge is stored either", () => {
    const watch = watched("junction", { U: 0.65 });
    watch.wait(1).change({ U: -5 });
    expect(watch.now().change.storage).toBeGreaterThan(0);
    watch.wait(5, () => {
      const { change, t, swarm, particles } = watch.now();
      const { regions } = placesOf(change.at(t));
      const { groups, carriers } = swarm.standing;
      const majorities = carriers.filter(({ group }) =>
        ["p: holes", "n: electrons"].includes(groups[group].name),
      );
      for (const { u, kind } of carriersIn(
        { ...swarm.standing, carriers: majorities },
        particles,
        regions,
      ))
        if (kind === "hole") expect(u).toBeLessThan(regions[0].u1);
        else expect(u).toBeGreaterThan(regions[2].u0);
    });
  });
});

describe("how carriers of the bar come and go", () => {
  it.each<Given<"crystal">>([
    { ND: 1e16, NA: 1e15 },
    { ND: 0, NA: 1e15 },
    { ND: 1e15, NA: 0, U: 5 },
    { ...UNDOPED, U: 5 },
  ])(
    "heating %o creates as many pairs as there are more minorities, and cooling lets as many recombine",
    (given) => {
      const watch = watched("crystal", { ...given, T: 300 });
      const minorities = () => Math.min(...numbersOf(watch.now().change.end));
      const cold = minorities();
      watch.change({ T: 800 }).wait(5);
      const more = minorities() - cold;
      expect(more).toBeGreaterThan(3);
      expect(watch.count).toEqual({ generation: more, recombination: 0 });
      watch.change({ T: 300 }).wait(5);
      expect(watch.count).toEqual({ generation: more, recombination: more });
    },
  );

  it("impurities give their electrons without a flash", () => {
    const watch = watched("crystal", { ND: 1e15, NA: 0, T: 30 });
    const [few] = numbersOf(watch.now().change.end);
    watch.change({ T: 300 }).wait(5);
    expect(numbersOf(watch.now().change.end)[0]).toBeGreaterThan(few);
    expect(watch.count).toEqual({ generation: 0, recombination: 0 });
  });

  it("partners that a field pulled apart come closer in each frame, and not by way of the contact", () => {
    const watch = watched("crystal", { ...UNDOPED, T: 700, U: 5 });
    watch.wait(8).change({ T: 300 });
    const apart = new Map<string, number>();
    let met = 0;
    watch.wait(5, ({ carriers }) => {
      const { swarm, particles } = watch.now();
      const placeOf = new Map(
        carriers.map((carrier) => [carrier.key.split("/")[0], carrier]),
      );
      const meeting = swarm.standing.carriers.filter(({ legs }) => {
        const last = legs.at(-1);
        return last?.to?.by === "pair" && last.since < particles;
      });
      for (const { id, legs } of meeting) {
        const place = placeOf.get(String(id));
        const { to } = legs.at(-1)!;
        if (!place || to?.by !== "pair") continue;
        const left = Math.abs(place.u - to.at.u);
        const key = String(id);
        const before = apart.get(key);
        if (before === undefined) met++;
        else expect(left).toBeLessThanOrEqual(before + 1e-9);
        apart.set(key, left);
      }
    });
    expect(met).toBe(2 * watch.count.recombination);
  });

  it.each([0.5, 1, 1.5, 1.9])(
    "nobody stands or flashes at the place of another one when a change is turned back after %d s",
    (seconds) => {
      const watch = watched("crystal", { ...UNDOPED, T: 700 });
      watch.wait(3).change({ T: 300 }).wait(seconds).change({ T: 700 });
      const expectApart = (dots: readonly (Carrier | Flash)[]) =>
        dots.forEach((dot, i) => {
          for (const other of dots.slice(i + 1))
            if (other.kind === dot.kind)
              expect(distance(dot, other)).toBeGreaterThan(0.015);
        });
      watch.wait(6, () => {
        const { standing } = watch.now().swarm;
        const { particles } = watch.now();
        const regions = [{ u0: 0, u1: 1 }];
        const resting = standing.carriers.filter(({ legs, origin }) => {
          const last = legs.at(-1);
          return last ? !last.to && last.since + 1 < particles : !origin;
        });
        expectApart(
          carriersIn({ ...standing, carriers: resting }, particles, regions),
        );
        expectApart(flashesIn(standing, particles, regions));
      });
    },
  );

  it("changes in the pause and the way back leave no flash, and nothing to remember", () => {
    const watch = watched("crystal", { ...UNDOPED, T: 500 }).wait(1);
    const sizeOf = () => JSON.stringify(watch.now().swarm).length;
    watch.change({ T: 520 }).change({ T: 500 });
    const size = sizeOf();
    for (let i = 0; i < 20; i++) watch.change({ T: i % 2 ? 300 : 800 - i });
    watch.change({ T: 500 });
    expect(sizeOf()).toBe(size);
    watch.wait(3);
    expect(watch.count).toEqual({ generation: 0, recombination: 0 });
  });

  it("pairs come while a slider is dragged", () => {
    const watch = watched("crystal", { ...UNDOPED, T: 300 });
    for (let i = 1; i <= 100; i++) watch.change({ T: 300 + 5 * i }).wait(0.03);
    expect(watch.count.generation).toBeGreaterThan(3);
    expect(watch.count.recombination).toBe(0);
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
      const next = swarmAfter(swarm, states[i % 2], time);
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
  const swarm = swarmOf(state);
  const flashes: Flash[] = [];
  for (let time = 0; time < seconds; time += 0.5)
    flashes.push(...particlesAt(swarm, time, state).flashes);
  return flashes;
}

describe("where passing carriers begin and end", () => {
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

  it("a pass ends as it began when nothing flows any more", () => {
    const flowing = solved("junction", { U: 0.6 });
    const still = solved("junction", { U: 0 });
    const swarm = swarmAfter(swarmOf(flowing), still, 10);
    const passing = (time: number) =>
      particlesAt(swarm, time, still).carriers.filter(
        (carrier) => !isStanding(carrier),
      ).length;
    expect(passing(10)).toBeGreaterThan(10);
    expect(passing(12)).toBeGreaterThan(0);
    expect(passing(14)).toBe(0);
  });
});

it("in cut-off the pairs that carry the reverse current are created in the zone of the collector", () => {
  const state = solved("bipolar", { UBE: -1, UCE: 5 });
  const { jB, jC } = state.values as Record<string, number>;
  expect(state.case).toBe("cutoff");
  expect(jC).toBeGreaterThan(1e-8);
  expect(jB).toBeLessThan(-1e-8);
  const flowing = flowsOf(state).filter(({ count }) => count > 0);
  expect(flowing.map(({ name }) => name)).toContain(
    "generation at the blocking junction",
  );
});

it("without U_DS as many pairs recombine at the source of a MOSFET as at its drain", () => {
  const state = solved("mosfet", { UDS: 0, UBS: 0.5 });
  const { IBD } = state.values as Record<string, number>;
  expect(state).toHaveProperty("IBS", IBD);
  /** Pairs on their way from one half of the device */
  const pairsFrom = (isThere: (u: number) => boolean) =>
    flowsOf(state)
      .filter(({ pass }) => {
        const { ways, recombines } = pass(() => 0.5);
        return recombines && isThere(ways.electron![0].u);
      })
      .reduce((sum, { count }) => sum + count, 0);
  const atDrain = pairsFrom((u) => u > 0.5);
  expect(atDrain).toBeGreaterThan(1);
  expect(pairsFrom((u) => u < 0.5)).toBeCloseTo(atDrain, 6);
});
