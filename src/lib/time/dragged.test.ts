import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import { afterEach, expect, it, vi } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { DEVICES, solved } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import { atRest, changeOf } from "./change";

afterEach(() => vi.restoreAllMocks());

it("of all changes of a dragged slider only the one that is shown computes a process", () => {
  const begin = vi.spyOn(DEVICES.junction, "begin");
  const settings = INITIAL.junction;
  let change = atRest(solved("junction", settings, DEFAULTS));
  for (const U of [0.1, 0.2, 0.3, 0.4, 0.5])
    ({ change } = changeOf(change, 0, { ...settings, U }, DEFAULTS));
  expect(begin).not.toHaveBeenCalled();
  for (const t of [0.1, 0.2, 0.3]) change.at(t * change.tau);
  expect(begin).toHaveBeenCalledTimes(1);
});

it.each<[string, Simulation, (share: number) => object]>([
  ["voltage", "junction", (share) => ({ U: 0.3 + 0.2 * share })],
  ["light", "junction", (share) => ({ light: 0.5 + 0.4 * share })],
  ["light", "crystal", (share) => ({ light: 0.5 + 0.4 * share, U: 1 })],
  ["voltage", "bipolar", (share) => ({ UBE: 0.5 + 0.2 * share })],
  ["voltage", "mosfet", (share) => ({ UGS: 0.5 + 0.4 * share })],
])(
  "the %s of a %s pulled for long leaves none of the moments behind that were shown on the way",
  async (_, simulation, pulled) => {
    setFlagsFromString("--expose-gc");
    const collect = runInNewContext("gc") as () => void;
    const settings = INITIAL[simulation];
    let change = atRest(solved(simulation, settings, DEFAULTS));
    const shown: WeakRef<object>[] = [];
    for (let frame = 0; frame < 60; frame++) {
      const t = 0.05 * change.tau;
      const next = { ...settings, ...pulled(Math.sin(frame / 5)) };
      ({ change } = changeOf(change, t, next, DEFAULTS));
      shown.push(new WeakRef(change.at(0.05 * change.tau)));
    }
    // What a `WeakRef` was made of stays until the next turn.
    await new Promise((resume) => setTimeout(resume));
    collect();
    const left = shown.filter((state) => state.deref());
    // The process needs where it began, and may have looked up a moment or two.
    expect(left.length).toBeLessThan(10);
    expect(change.end.simulation).toBe(simulation);
  },
);
