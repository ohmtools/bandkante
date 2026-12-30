import { expect } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { INITIAL, type Settings } from "~/lib/parameters";
import { placesOf } from "~/lib/places";
import type { SettingsOf, Simulation } from "~/lib/settings";
import {
  adjusted,
  after,
  begun,
  isRunning,
  momentOf,
  particlesOf,
  type Run,
  stepped,
  TEMPO,
  type Tempo,
} from "~/lib/time";

import type { Carrier, Flash, Particles } from "./index";
import { FLASH } from "./spot";

export const distance = (
  a: { u: number; v: number },
  b: { u: number; v: number },
) => Math.hypot(a.u - b.u, 0.3 * (a.v - b.v));

/** Contacts: left and right, base and substrate below, the pads of the MOSFET, the edge of a metal */
const isAtContact = ({ u, v }: Carrier) =>
  u < 0.025 ||
  u > 0.975 ||
  v > 0.97 ||
  distance({ u, v }, { u: 0.09, v: 1 / 3 }) < 0.02 ||
  distance({ u, v }, { u: 0.91, v: 1 / 3 }) < 0.02 ||
  Math.abs(u - 0.42) < 0.01;

const NEAR = 0.025;

/** s between two frames, and what a flash ages meanwhile */
const FRAME = 0.01;
const OLDER = FRAME / FLASH;

const say = ({ key, kind, u, v }: Carrier) =>
  `${kind} ${key} at ${u.toFixed(4)}, ${v.toFixed(4)}`;

/** Who stands has a number as its key, who passes the name of its flow. */
export const isStanding = ({ key }: Carrier) => /^\d/.test(key);

/**
 * New flashes and the pairs that belong to them: exactly one electron and one hole each, and nobody else.
 * Returns how many belong to carriers that stand.
 */
function expectPairs(
  flashes: readonly Flash[],
  carriers: readonly Carrier[],
  what: string,
  near = NEAR,
) {
  const left = new Set(carriers);
  let standing = 0;
  for (const flash of flashes)
    for (const kind of ["electron", "hole"]) {
      const [partner] = [...left]
        .filter((one) => one.kind === kind && distance(one, flash) < near)
        .toSorted((a, b) => distance(a, flash) - distance(b, flash));
      if (!partner)
        expect.fail(
          `${what}: a ${flash.kind} at ${flash.u}, ${flash.v} has no ${kind}, only ${carriers.map(say).join("; ")}`,
        );
      left.delete(partner);
      if (kind === "hole" && isStanding(partner)) standing++;
    }
  for (const carrier of left)
    if (!isAtContact(carrier) && carrier.opacity > 0.02)
      expect.fail(`${what} out of nowhere: ${say(carrier)}`);
  return standing;
}

/** All rules that hold from one frame to the next, and how many of the standing flash newly; the edges of the regions, `moved` so far, take their carriers along. */
function expectSmooth(before: Particles, now: Particles, moved: number) {
  const [last, next] = [before, now].map(
    ({ carriers }) => new Map(carriers.map((one) => [one.key, one])),
  );
  expect(last.size).toBe(before.carriers.length);
  expect(next.size).toBe(now.carriers.length);
  for (const [key, carrier] of next) {
    const was = last.get(key);
    if (was && distance(was, carrier) >= 0.08 + moved)
      expect.fail(`${say(was)} jumps: ${say(carrier)}`);
  }

  const isOneOf = (list: readonly Flash[], one: Flash, older: number) =>
    list.some(
      ({ kind, u, v, age }) =>
        kind === one.kind &&
        distance({ u, v }, one) < NEAR + moved &&
        Math.abs(age - one.age - older) < 1e-6,
    );
  const isNew = (flash: Flash) => !isOneOf(before.flashes, flash, -OLDER);
  const fresh = now.flashes.filter(isNew);
  const appearing = now.carriers.filter(({ key }) => !last.has(key));
  const vanishing = before.carriers.filter(({ key }) => !next.has(key));
  const of = (kind: Flash["kind"]) =>
    fresh.filter((flash) => flash.kind === kind);
  const standing = {
    generation: expectPairs(of("generation"), appearing, "appears"),
    recombination: expectPairs(
      of("recombination"),
      vanishing,
      "vanishes",
      NEAR + moved,
    ),
  };

  // A flash is neither cut off nor does it begin late.
  const lasting = before.flashes.filter(({ age }) => age < 1 - OLDER - 1e-6);
  for (const flash of lasting)
    if (!isOneOf(now.flashes, flash, OLDER)) expect.fail("a flash is cut off");
  for (const { age } of fresh) expect(age).toBeLessThan(OLDER + 1e-6);
  return standing;
}

const edgesOf = (run: Run) =>
  placesOf(momentOf(run)).regions.flatMap(({ u0, u1 }) => [u0, u1]);

/** One simulation, as if somebody used it; every frame is checked. */
export function watched<S extends Simulation>(
  simulation: S,
  given: Partial<SettingsOf[S]> = {},
) {
  let run: Run = begun(
    undefined,
    { ...(INITIAL[simulation] as Settings), ...given } as Settings,
    DEFAULTS,
    { simulation, lessMotion: false },
  );
  let tempo: Tempo = TEMPO[simulation];
  let shown = particlesOf(run);
  let edges = edgesOf(run);
  /** Pairs of standing carriers that flashed while it was watched */
  const count = { generation: 0, recombination: 0 };

  const self = {
    now: () => run,
    /** What stands, in a device where the current passes between them */
    standing() {
      if ("gas" in run.swarm) throw new Error("In a junction nobody stands.");
      return run.swarm.standing;
    },
    particles: () => shown,
    count,
    change(patch: Partial<SettingsOf[S]>) {
      const { settings } = run.change.end;
      const next = begun(run, { ...settings, ...patch } as Settings, DEFAULTS, {
        simulation,
        lessMotion: false,
      });
      tempo = adjusted(tempo, next.change.tau, isRunning(run));
      run = next;
      const particles = particlesOf(run);
      expect(particles).toEqual(shown);
      edges = edgesOf(run);
      return self;
    },
    wait(seconds: number, each?: (particles: Particles) => void) {
      for (let i = 0; i < Math.round(seconds / FRAME); i++) {
        run = after(run, FRAME, tempo);
        const next = particlesOf(run);
        const places = edgesOf(run);
        const moved = places.map((edge, i) => Math.abs(edge - edges[i]));
        const flashed = expectSmooth(shown, next, Math.max(...moved));
        count.generation += flashed.generation;
        count.recombination += flashed.recombination;
        edges = places;
        shown = next;
        each?.(shown);
      }
      return self;
    },
    step(count: number) {
      for (let i = 0; i < Math.abs(count); i++)
        run = stepped(run, count > 0 ? 1 : -1, tempo);
      shown = particlesOf(run);
      edges = edgesOf(run);
      return self;
    },
  };
  return self;
}
