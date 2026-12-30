import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { solved } from "~/lib/devices";
import { type Patch, settingsWith } from "~/lib/parameters";
import { placesOf } from "~/lib/places";
import type { Simulation } from "~/lib/settings";
import { momentOf } from "~/lib/time";

import { carriersIn, crowdOf } from "./crowd";
import { FINER, numberOf } from "./finer";
import { fieldsOf } from "./minorities";
import { epochsOf, passingIn } from "./passes";
import { groupsOf } from "./standing";
import { watched } from "./testing";

const stateWith = (simulation: Simulation, given: Patch): State =>
  solved(simulation, settingsWith(simulation, given), DEFAULTS);

/** Shares of a region where carriers stand or pass, in order */
function sharesIn(
  { u0, u1 }: { u0: number; u1: number },
  places: readonly { u: number }[],
) {
  const inside = places.filter(({ u }) => u > u0 && u < u1);
  return inside.map(({ u }) => (u - u0) / (u1 - u0)).toSorted((a, b) => a - b);
}

/** How far the places left of which some shares of all are lie from those that a density asks for, at most */
const farthest = (shares: readonly number[], wanted: (k: number) => number) =>
  Math.max(
    ...[0.1, 0.25, 0.5, 0.75, 0.9].map((k) =>
      Math.abs(shares[Math.floor(k * shares.length)] - wanted(k)),
    ),
  );

describe("stored minorities", () => {
  const holesOf = (given: Patch) =>
    groupsOf(stateWith("junction", given)).find(
      ({ name }) => name === "n: holes",
    )!.count;

  it("are by the root of the density as many as the majorities", () => {
    for (const U of [0.4, 0.5, 0.6]) {
      const state = stateWith("junction", { U });
      const groups = groupsOf(state);
      const { count: electrons } = groups.find(
        ({ name }) => name === "n: electrons",
      )!;
      const { ratio } = fieldsOf(state)[2].minorities!;
      expect(holesOf({ U })).toBeCloseTo(electrons * Math.sqrt(ratio), 6);
    }
    expect(holesOf({ U: 0.6 })).toBeGreaterThan(2 * holesOf({ U: 0.5 }));
    expect(numberOf(holesOf({ U: -5 }))).toBe(1);
  });

  it("stand where they are most: in a short region they fall linearly to the contact", () => {
    const state = stateWith("junction", { U: 0.6, Wn: 2e-3 });
    const { regions } = placesOf(state);
    const crowd = crowdOf(state);
    const holes = crowd.groups.findIndex(({ name }) => name === "n: holes");
    const carriers = crowd.carriers.filter(({ group }) => group === holes);
    const shares = sharesIn(
      regions[2],
      carriersIn({ ...crowd, carriers }, 0, regions),
    );
    expect(shares.length).toBeGreaterThan(3 * FINER);
    expect(farthest(shares, (k) => 1 - Math.sqrt(1 - k))).toBeLessThan(0.06);
  });

  it("flow off while the diode still conducts, and are gone when it blocks", () => {
    const watch = watched("junction", { U: 0.7 });
    const stored = () => {
      const { swarm, particles } = watch.now();
      const { regions } = placesOf(momentOf(watch.now()));
      const { groups, carriers } = swarm.standing;
      const holes = carriers.filter(
        ({ group, slot }) => groups[group].name === "n: holes" && slot !== null,
      );
      return carriersIn(
        { ...swarm.standing, carriers: holes },
        particles,
        regions,
      ).length;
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

describe("in the base", () => {
  /** Shares of the base where the injected carriers are, over many turns */
  function passingBase(given: Patch) {
    const state = stateWith("bipolar", given);
    const { regions } = placesOf(state);
    const epochs = epochsOf(state);
    const all = Array.from({ length: 60 }, (_, i) =>
      passingIn(epochs, 20 + 1.7 * i, regions),
    );
    const electrons = all.flatMap(({ carriers }) =>
      carriers.filter(
        ({ kind, key }) => kind === "electron" && !/^\d/.test(key),
      ),
    );
    return sharesIn(regions[2], electrons);
  }

  it("the density of those on their way falls linearly to the collector", () => {
    const shares = passingBase({ UBE: 0.7, UCE: 5 });
    expect(shares.length).toBeGreaterThan(1000);
    expect(farthest(shares, (k) => 1 - Math.sqrt(1 - k))).toBeLessThan(0.02);
  });

  it("in the inverse operation it falls to the emitter", () => {
    const shares = passingBase({ UBE: -1, UCE: -1.65 });
    expect(farthest(shares, (k) => Math.sqrt(k))).toBeLessThan(0.02);
  });

  it("in saturation it does not fall to 0", () => {
    const given = { UBE: 0.7, UCE: 0.05 };
    const { spread } = fieldsOf(stateWith("bipolar", given))[2].minorities!;
    expect(spread(0.9)).toBeGreaterThan(0.75);
    expect(farthest(passingBase(given), spread)).toBeLessThan(0.02);
  });
});
