import { describe, expect, it } from "vitest";

import { expectClose, reference } from "../../test/reference";
import { type ChangedConstants, constantsWith } from "./constants";
import { GUIDE } from "./guide";
import { type Lens, LENSES } from "./lenses";
import { allowed } from "./limits";
import { linkOf, readLink } from "./link";
import {
  type Patch,
  type Settings,
  settingsWith,
  SIMULATIONS,
} from "./parameters";
import { PRESETS } from "./presets";
import type { Simulation } from "./settings";

describe("reading", () => {
  type Expected = {
    sim: Simulation;
    set: Patch;
    lens: Lens | null;
    constants: ChangedConstants;
    ownConstants: boolean;
    limited?: Patch;
  } | null;
  const { cases } = reference<{ hash: string }, Expected>("app-links-read");

  it.each(cases)("$name", ({ given, expected, tolerance = 0 }) => {
    const link = readLink(given.hash);
    if (!expected || !link) return expect(link).toBe(expected);
    const { sim, set, lens, constants, ownConstants, limited } = expected;
    const settings = settingsWith(sim, set);
    expect(link).toEqual({
      simulation: sim,
      settings,
      lens,
      changed: ownConstants ? constants : null,
    });
    expectClose(
      allowed(sim, link.settings, constantsWith(constants)),
      { ...settings, ...limited },
      tolerance,
      tolerance && 1e-9,
    );
  });

  it("opens a link with the reference doping of the lifetime, which is no constant any more", () =>
    expect(
      readLink("#sim=bipolar&NB=2e17&c.Ntau=1e16&c.dWB=0.1"),
    ).toMatchObject({
      settings: { NB: 2e17 },
      changed: { dWB: 0.1 },
    }));

  it("throws at no text, cut off anywhere", () => {
    // A fixed row of numbers that look random
    let last = 1;
    const below = (end: number) => (last = (last * 48271) % 2147483647) % end;
    const pieces = [
      "#",
      "&",
      "=",
      "%",
      "sim=",
      "junction",
      "c.",
      "Wg_Si=1",
      "U",
    ];
    for (let i = 0; i < 200; i++) {
      const text = Array.from({ length: below(12) }, () =>
        below(3)
          ? pieces[below(pieces.length)]
          : String.fromCharCode(below(0xffff)),
      ).join("");
      expect(() => readLink(`#sim=junction&U=0.4${text}`)).not.toThrow();
      expect(() => readLink(text)).not.toThrow();
    }
  });
});

describe("writing", () => {
  type State = {
    sim: Simulation;
    params: Settings;
    lens: Lens;
    constants: ChangedConstants;
  };
  const { cases } = reference<State, { hash: string }>("app-links-written");

  it.each(cases)("$name", ({ given, expected }) => {
    const { sim, params, lens, constants } = given;
    expect(linkOf(sim, params, lens, constants)).toBe(expected.hash);
    expect(readLink(expected.hash)).toEqual({
      simulation: sim,
      settings: params,
      lens,
      changed: constants,
    });
  });

  it.each(SIMULATIONS)("is read as what was written: %s", (simulation) => {
    const sets = [
      ...Object.values(PRESETS[simulation]).map(({ set }) => set),
      ...GUIDE[simulation].map(({ set }) => set),
    ];
    const [lens] = LENSES[simulation];
    for (const set of sets) {
      const settings = settingsWith(simulation, set);
      expect(readLink(linkOf(simulation, settings, lens, {}))).toEqual({
        simulation,
        settings,
        lens,
        changed: {},
      });
    }
  });
});
