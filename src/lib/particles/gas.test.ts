import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { junction } from "~/lib/junction";
import { INITIAL } from "~/lib/parameters";
import { placesOf } from "~/lib/places";
import { momentOf } from "~/lib/time";

import { numberOf } from "./finer";
import { FARTHEST, type Gas, gasAfter, gasAt, gasOf } from "./gas";
import { type Carrier, particlesAt } from "./index";
import { groupsOf } from "./standing";
import { watched } from "./testing";

type Given = Partial<typeof INITIAL.junction>;

const stateWith = (given: Given) =>
  junction.solve({ ...INITIAL.junction, ...given }, DEFAULTS);

/** Pictures of a steady state, one after the other */
function picturesOf(given: Given, { every = 0.1, seconds = 30 } = {}) {
  const state = stateWith(given);
  const { regions } = placesOf(state);
  let gas: Gas = gasOf(state);
  return Array.from({ length: seconds / every }, (_, i) => {
    gas = gasAfter(gas, state, i * every);
    return gasAt(gas, i * every, regions);
  });
}

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const spanOf = (given: Given, region: number) =>
  placesOf(stateWith(given)).regions[region];

const inside = (
  carriers: readonly Carrier[],
  kind: Carrier["kind"],
  { u0, u1 }: { u0: number; u1: number },
) => carriers.filter(({ kind: its, u }) => its === kind && u > u0 && u < u1);

/** How far each one comes until the next picture, to the right */
function movesIn(
  pictures: ReturnType<typeof picturesOf>,
  belongs: (carrier: Carrier) => boolean,
) {
  return pictures.slice(1).flatMap(({ carriers }, i) => {
    const before = new Map(pictures[i].carriers.map((one) => [one.key, one]));
    return carriers.flatMap((now) => {
      const was = before.get(now.key);
      return was && belongs(now) && belongs(was) ? [now.u - was.u] : [];
    });
  });
}

describe("the majorities of a junction", () => {
  it.each<Given>([{ U: 0 }, { U: 0.7 }, { U: -5 }])(
    "are as many and stand as evenly with a current as without: %o",
    (given) => {
      const n = spanOf(given, 2);
      const { count } = groupsOf(stateWith(given)).find(
        ({ name }) => name === "n: electrons",
      )!;
      const pictures = picturesOf(given);
      const half = { u0: n.u0, u1: (n.u0 + n.u1) / 2 };
      const numbers = pictures.map(
        ({ carriers }) => inside(carriers, "electron", n).length,
      );
      expect(Math.abs(mean(numbers) / numberOf(count) - 1)).toBeLessThan(0.1);
      const near = pictures.map(
        ({ carriers }) => inside(carriers, "electron", half).length,
      );
      expect(mean(near) / mean(numbers)).toBeGreaterThan(0.45);
      expect(mean(near) / mean(numbers)).toBeLessThan(0.55);
    },
  );

  it("move as a crowd to the junction, and without a current they stay where they are", () => {
    const given = { U: 0.7 };
    const { u0, u1 } = spanOf(given, 2);
    const isElectronInN = ({ kind, u }: Carrier) =>
      kind === "electron" && u > u0 + 0.02 && u < u1 - 0.02;
    const moves = movesIn(picturesOf(given), isElectronInN);
    const drift = mean(moves);
    expect(drift).toBeLessThan(0);

    const still = movesIn(picturesOf({ U: 0 }), isElectronInN);
    expect(Math.abs(mean(still))).toBeLessThan(0.05 * Math.abs(drift));
  });
});

describe("without a voltage", () => {
  /** How often somebody comes out of the zone on the other side, by kind and direction */
  function crossingsOf(given: Given) {
    const { u0, u1 } = spanOf(given, 1);
    const sides = new Map<string, number>();
    const count = { electron: [0, 0], hole: [0, 0] };
    for (const { carriers } of picturesOf(given, { seconds: 60 }))
      for (const { key, kind, u } of carriers) {
        if (u > u0 && u < u1) continue;
        const side = u >= u1 ? 1 : 0;
        if (sides.has(key) && sides.get(key) !== side) count[kind][side]++;
        sides.set(key, side);
      }
    return count;
  }

  it("now and then one crosses the zone, as many in one direction as in the other", () => {
    for (const [left, right] of Object.values(crossingsOf({ U: 0 }))) {
      expect(left).toBeGreaterThan(5);
      expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
    }
  });

  it("but in reverse nobody climbs over the barrier", () => {
    const { electron, hole } = crossingsOf({ U: -1 });
    expect(electron[0]).toBe(0);
    expect(hole[1]).toBe(0);
  });
});

describe("only in the depletion zone somebody is fast", () => {
  it("in reverse the pairs are pulled apart, electrons to the right and holes to the left", () => {
    const given = { U: -5, light: 1 };
    const zone = spanOf(given, 1);
    const pictures = picturesOf(given);
    const speedIn = (kind: Carrier["kind"], from: number, to: number) =>
      movesIn(
        pictures,
        (one) => one.kind === kind && one.u > from && one.u < to,
      );
    const beside = mean(speedIn("electron", zone.u1, 1).map(Math.abs));
    expect(mean(speedIn("electron", zone.u0, zone.u1))).toBeGreaterThan(
      2 * beside,
    );
    expect(mean(speedIn("hole", zone.u0, zone.u1))).toBeLessThan(-2 * beside);
  });

  it.each<Given>([
    { U: 0.7 },
    { U: -5 },
    { U: -5, light: 1 },
    { U: 0.6, Wn: 2e-3 },
  ])("nobody flies through a neutral region: %o", (given) => {
    const zone = spanOf(given, 1);
    const isBeside = ({ u }: Carrier) => u < zone.u0 || u > zone.u1;
    const moves = movesIn(picturesOf(given, { every: 0.05 }), isBeside);
    // A flight from the contact to the zone would take at least a second.
    expect(moves.filter((move) => Math.abs(move) > 0.02)).toEqual([]);
  });
});

describe("stored minorities", () => {
  it("are where the density has them: in a short region they fall linearly to the contact", () => {
    const given = { U: 0.6, Wn: 2e-3 };
    const n = spanOf(given, 2);
    const shares = picturesOf(given)
      .flatMap(({ carriers }) => inside(carriers, "hole", n))
      .map(({ u }) => (u - n.u0) / (n.u1 - n.u0))
      .toSorted((a, b) => a - b);
    for (const k of [0.1, 0.25, 0.5, 0.75, 0.9])
      expect(shares[Math.floor(k * shares.length)]).toBeCloseTo(
        1 - Math.sqrt(1 - k),
        1,
      );
  });

  it("flow off while the diode still conducts, and are gone when it blocks", () => {
    const watch = watched("junction", { U: 0.7 });
    const stored = () => {
      const { regions } = placesOf(momentOf(watch.now()));
      return inside(watch.particles().carriers, "hole", regions[2]).length;
    };
    const before = stored();
    watch.change({ U: -5 });
    const { storage, recovery } = watch.now().change;
    const numbers: { t: number; count: number }[] = [];
    // Every dot is compared with every other one: so few frames as tell it
    while (watch.now().t < 1.2 * recovery!) {
      watch.step(5);
      numbers.push({ t: watch.now().t, count: stored() });
    }
    const at = (time: number) => numbers.find(({ t }) => t >= time)!.count;
    expect(at(storage! / 2)).toBeGreaterThan(before / 2);
    expect(at(storage!)).toBeLessThan(0.95 * before);
    expect(at(recovery!)).toBeLessThan(before / 2);
    expect(at(storage!)).toBeGreaterThan(at(recovery!));
  });
});

it("everybody trembles, also without a current, but only around its place", () => {
  const all = picturesOf({ U: 0 }, { every: 0.03, seconds: 6 }).flatMap(
    ({ carriers }) => carriers.map(({ tremble }) => tremble!),
  );
  const far = all.map(({ x, y }) => Math.hypot(x, y));
  expect(far.filter((radius) => radius > FARTHEST)).toEqual([]);
  expect(mean(far)).toBeGreaterThan(0.4 * FARTHEST);
  for (const axis of ["x", "y"] as const)
    expect(Math.abs(mean(all.map((one) => one[axis])))).toBeLessThan(0.02);
});

it("steps back show the same picture, also from before a change", () => {
  const watch = watched("junction", { U: 0.6 }).wait(1);
  const pictureOf = () => {
    const { swarm, particles } = watch.now();
    return particlesAt(swarm, particles, momentOf(watch.now()));
  };
  const before = pictureOf();
  watch.change({ U: -5 }).step(12);
  expect(pictureOf()).not.toEqual(before);
  expect(watch.step(-12).particles()).toEqual(before);
});
