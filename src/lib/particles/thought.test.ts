import { describe, expect, it, vi } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { junction } from "~/lib/junction";
import { INITIAL } from "~/lib/parameters";
import { placesOf } from "~/lib/places";

import { carriersIn, crowdOf } from "./crowd";
import type { Carrier } from "./index";
import { distance } from "./testing";
import { THOUGHT, thoughtAt } from "./thought";

// So few that each flash can be told from the next one
vi.mock("./finer", () => ({
  FINER: 2,
  numberOf: (count: number) => Math.ceil(2 * count),
}));
const IN_EACH = 26;

const stateWith = (given: Partial<typeof INITIAL.junction>) =>
  junction.solve({ ...INITIAL.junction, ...given }, DEFAULTS);

const numberOf = (
  kind: string,
  { carriers }: { carriers: readonly Carrier[] },
) => carriers.filter((carrier) => carrier.kind === kind).length;

describe.each([
  [{}, 0],
  [{}, 7.3],
  [{ NA: 1e14, ND: 1e18 }, 0],
  [{ U: -20 }, 20],
  [{ metal: false, NA: 1e18, ND: 1e15, U: -100 }, 3],
])("two crystals become the junction %o after %d s", (given, began) => {
  const state = stateWith(given);
  const { regions } = placesOf(state);
  const frames = Array.from({ length: 361 }, (_, i) => {
    const seconds = (i * THOUGHT) / 360;
    return thoughtAt(seconds, state, began + seconds);
  });

  it("they begin apart, with as many electrons as holes", () => {
    const first = frames[0];
    expect(first.gap).toBeCloseTo(0.16, 9);
    expect(first.zone).toEqual({ u0: 0.42, u1: 0.42 });
    expect(numberOf("hole", first)).toBe(IN_EACH);
    expect(numberOf("electron", first)).toBe(IN_EACH);
    for (const { kind, u } of first.carriers)
      if (kind === "hole") expect(u).toBeLessThan(0.34);
      else expect(u).toBeGreaterThan(0.5);
  });

  it("the gap only closes, then the zone only grows until it is that of the device", () => {
    frames.slice(1).forEach(({ gap, zone }, i) => {
      const before = frames[i];
      expect(gap).toBeLessThanOrEqual(before.gap);
      expect(zone.u0).toBeLessThanOrEqual(before.zone.u0);
      expect(zone.u1).toBeGreaterThanOrEqual(before.zone.u1);
      if (gap > 0) expect(zone.u1 - zone.u0).toBe(0);
    });
    const { gap, zone } = frames.at(-1)!;
    expect(gap).toBe(0);
    expect(zone.u0).toBeCloseTo(regions[1].u0, 9);
    expect(zone.u1).toBeCloseTo(regions[1].u1, 9);
  });

  it("nobody jumps, and each pair meets at one flash", () => {
    const flashes = Math.max(...frames.map(({ flashes }) => flashes.length));
    expect(flashes).toBeGreaterThanOrEqual(6);
    frames.slice(1).forEach((now, i) => {
      const before = new Map(frames[i].carriers.map((one) => [one.key, one]));
      for (const carrier of now.carriers)
        expect(distance(carrier, before.get(carrier.key)!)).toBeLessThan(0.08);
      const gone = before.size - now.carriers.length;
      expect(gone).toBe(gone && 2 * now.flashes.length);
    });
    expect(numberOf("hole", frames.at(-1)!)).toBe(IN_EACH - flashes);
    expect(numberOf("electron", frames.at(-1)!)).toBe(IN_EACH - flashes);
    expect(frames.at(-1)!.flashes).toEqual([]);
  });

  it("both partners of a pair are at their flash when it begins", () => {
    const begin = frames.findIndex(({ flashes }) => flashes.length > 0);
    const { flashes } = frames[begin];
    for (const kind of ["electron", "hole"]) {
      const partners = frames[begin - 1].carriers
        .filter(({ kind: its, key }) => its === kind && key.startsWith("pair/"))
        .map(({ u, v }) => {
          expect(u).toBeCloseTo(0.42, 1);
          return v;
        })
        .toSorted((a, b) => a - b);
      expect(partners).toHaveLength(flashes.length);
      const heights = flashes.map(({ v }) => v).toSorted((a, b) => a - b);
      partners.forEach((v, i) =>
        expect(Math.abs(v - heights[i]), `${kind} at ${v}`).toBeLessThan(0.01),
      );
    }
  });

  it("nobody who remains stands in the zone, and all stand where the device has them", () => {
    const { carriers } = frames.at(-1)!;
    const fresh = carriersIn(crowdOf(state), began + THOUGHT, regions);
    const common = carriers.filter((carrier) =>
      fresh.some((other) => distance(carrier, other) < 1e-6),
    );
    expect(common.length).toBeGreaterThanOrEqual(Math.min(carriers.length, 12));
    for (const { u } of carriers)
      expect(u < regions[1].u0 || u > regions[1].u1).toBe(true);
  });
});
