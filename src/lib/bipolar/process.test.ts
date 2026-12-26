import { describe, expect, it } from "vitest";

import type { SettingsOf } from "~/lib/settings";
import { atRest, changeOf } from "~/lib/time/change";

import { limits } from "./effects";
import type { BipolarState } from "./state";
import { type Given, solved } from "./testing";

const PARTS = Array.from({ length: 61 }, (_, k) => k / 60);

const wayOf = (before: Given, after: Given) => {
  const shown = solved(before);
  const settings: SettingsOf["bipolar"] = { ...shown.settings, ...after };
  const { change } = changeOf(atRest(shown), 0, settings, shown.constants);
  return PARTS.map((part) => change.at(part * change.duration) as BipolarState);
};

const jCOf = ({ values }: BipolarState) => values.jC!;

describe("the base is never punched through on the way", () => {
  it.each<[Given, Given]>([
    [
      { NB: 1e16, NC: 1e16, WB: 1e-4, UBE: -1, UCE: 1 },
      { UBE: 0.65, UCE: 10 },
    ],
    [
      { NB: 1e17, NC: 3e16, WB: 3e-5, UBE: -3, UCE: -2 },
      { UBE: 0.6, UCE: 10 },
    ],
    // Here the emitter alone would punch it through.
    [
      { NB: 1.6e17, NC: 1e15, WB: 2.6e-5, UBE: -4.5, UCE: 0.8 },
      { WB: 1e-5, UBE: 0.3 },
    ],
  ])("from %o to %o", (before, after) => {
    const way = wayOf(before, after);
    const [first, last] = [way[0], way.at(-1)!];
    expect(first.settings.UBE).toBe(before.UBE);
    expect(limits(first)).toEqual([]);
    expect(limits(last)).toEqual([]);
    const most = 1.01 * Math.max(jCOf(first), jCOf(last));
    way.forEach((state, k) => {
      expect(limits(state)).toEqual([]);
      expect(jCOf(state)).toBeLessThan(most);
      const { UBE, UCE } = state.settings;
      const was = way[Math.max(0, k - 1)].settings;
      expect(UBE).toBeGreaterThanOrEqual(was.UBE);
      expect(Math.abs(UCE - was.UCE)).toBeLessThan(2);
    });
  });
});
