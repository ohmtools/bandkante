import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { solved } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { expectClose, reference } from "../../../test/reference";
import { atRest, type Change, changeOf, pace } from "./change";
import { adjusted, slowUntil, TEMPO } from "./tempo";

type Given<S extends Simulation = Simulation> = Partial<SettingsOf[S]>;

const settingsWith = <S extends Simulation>(simulation: S, given: Given<S>) =>
  ({
    ...INITIAL[simulation],
    ...given,
    ...("metal" in given && { metal: !!given.metal }),
  }) as SettingsOf[S];

const resting = <S extends Simulation>(simulation: S, given: Given<S> = {}) =>
  atRest(solved(simulation, settingsWith(simulation, given), DEFAULTS));

/** The settings after some more of them have changed */
const changed = (before: Change, t: number, given: Given) =>
  changeOf(
    before,
    t,
    { ...before.end.settings, ...given } as SettingsOf[Simulation],
    DEFAULTS,
  );

const { cases, t: times } = reference<
  { sim: Simulation; before: Given; after: Given },
  {
    begins: string;
    tau: number | null;
    settings?: Record<string, number[]>;
    jC?: number[];
    jB?: number[];
    ID?: number[];
  }
>("time-changes") as unknown as {
  t: number[];
  cases: ReturnType<
    typeof reference<
      { sim: Simulation; before: Given; after: Given },
      {
        begins: string;
        tau: number | null;
        settings?: Record<string, number[]>;
      } & Record<string, unknown>
    >
  >["cases"];
};

describe("what a change begins, and the settings on their way", () => {
  it.each(cases)("$name", ({ given, expected, tolerance }) => {
    const { sim, before, after } = given;
    const { begins, tau, settings, ...currents } = expected;
    const found = changeOf(
      resting(sim, before),
      0,
      settingsWith(sim, { ...before, ...after }),
      DEFAULTS,
    );
    expect(found.begins).toBe(begins);
    if (tau !== null) expectClose(found.change.tau, tau, tolerance!);

    const moments = times.map((t) => found.change.at(t * tau!));
    for (const [name, values] of Object.entries(settings ?? {}))
      expectClose(
        moments.map(
          (state) =>
            (state.settings as unknown as Record<string, number>)[name],
        ),
        values,
        tolerance!,
      );
    for (const [name, values] of Object.entries(currents))
      expectClose(
        moments.map(({ values }) => values[name as keyof typeof values]),
        values,
        tolerance!,
      );
  });
});

const CHANGES: [Simulation, Given, Given][] = [
  ["crystal", {}, { T: 400, U: 3, light: 0.5 }],
  ["crystal", { light: 1, U: 5 }, { light: 0, T: 80 }],
  ["crystal", { material: "SiO2" }, { U: 5, T: 500 }],
  ["junction", { U: 0.6 }, { U: -5, T: 350 }],
  ["junction", { U: 0.6, metal: true }, { U: -5, light: 1 }],
  ["junction", { U: -5 }, { U: 0.5, tau0: 1e-7, light: 0.3 }],
  ["bipolar", {}, { UCE: 0.1, T: 350, WB: 3e-4 }],
  ["mosfet", {}, { UGS: 0.1, UDS: 3, T: 250 }],
];

const plain = ({ settings, values, case: name, tau }: State) => ({
  settings,
  values,
  name,
  tau,
});

it.each([
  ["with stored charge", { U: 0.8, T: 330 }, { U: -2 }],
  ["without", { U: 0 }, { U: 0.6 }],
])(
  "the whole process takes at most 6 s in its slow motion, %s",
  (_, from, to) => {
    for (const tau0 of [1e-8, 3e-7, 2e-6, 1e-5, 1e-4]) {
      const { change } = changed(resting("junction", { ...from, tau0 }), 0, to);
      const { slow } = adjusted(TEMPO.junction, pace(change), false);
      expect(change.duration * slow).toBeLessThanOrEqual(6 * (1 + 1e-9));
      expect(change.duration * slow).toBeGreaterThanOrEqual(0.6 * (1 - 1e-9));
      // What flows off is shown slower.
      const recovery = change.recovery ?? 0;
      const tempo = { ...TEMPO.junction, slow };
      const more = recovery * (slowUntil(tempo, recovery) - slow);
      expect(more).toBeLessThanOrEqual(5 * (1 + 1e-9));
    }
  },
);

describe("on the screen, in the tempo that adjusts itself", () => {
  const MARGIN = 1 + 1e-9;
  const seconds = (
    simulation: Simulation,
    before: Given,
    after: Given,
    start = TEMPO[simulation],
  ) => {
    const from = resting(simulation, before);
    const settings = { ...from.end.settings, ...after };
    const { change } = changeOf(
      from,
      0,
      settings as SettingsOf[Simulation],
      DEFAULTS,
      start,
    );
    const tempo = adjusted(start, pace(change), false);
    return change.duration * tempo.slow;
  };

  it.each<[Simulation, Given, Given]>([
    ["crystal", {}, { T: 350 }],
    ["crystal", {}, { U: 5 }],
    ["crystal", { light: 0.5 }, { T: 350 }],
    ["crystal", { light: 0.5 }, { tau0: 1e-6 }],
    ["junction", {}, { U: -5 }],
    ["junction", { U: -5 }, { U: 0 }],
    ["junction", { U: 0.7 }, { T: 350 }],
    ["junction", { U: 0.7 }, { tau0: 3e-6 }],
    ["bipolar", {}, { T: 350 }],
    ["bipolar", { type: "pnp" }, { WB: 5e-5 }],
    ["bipolar", { UBE: -1 }, { UCE: 10 }],
    ["mosfet", {}, { T: 350 }],
    ["mosfet", { UGS: 0 }, { UDS: 3 }],
  ])(
    "in the %s from %o to %o the picture only glides, for 0.6 to 2 s",
    (...change) => {
      expect(seconds(...change)).toBeLessThanOrEqual(2 * MARGIN);
      expect(seconds(...change)).toBeGreaterThanOrEqual(0.6 / MARGIN);
    },
  );

  it("a glide takes no longer whatever the lifetime and the tempo before", () => {
    for (const tau0 of [1e-8, 3e-7, 2e-6, 1e-5, 1e-4])
      for (const slow of [5e3, 5e4, 5e5, 5e6])
        expect(
          seconds(
            "junction",
            { tau0 },
            { T: 350 },
            { ...TEMPO.junction, slow },
          ),
        ).toBeLessThanOrEqual(2 * MARGIN);
  });

  it.each<[Simulation, Given, Given]>([
    ["crystal", {}, { light: 0.5 }],
    ["crystal", { light: 0.5 }, { light: 0 }],
    ["crystal", { light: 0.5 }, { U: 5 }],
    ["junction", {}, { U: 0.7 }],
    ["junction", { U: 0.7 }, { U: 0 }],
    ["junction", {}, { light: 0.5 }],
    ["junction", {}, { U: 0.7, T: 350 }],
    ["bipolar", {}, { UBE: 0.7 }],
    ["mosfet", {}, { UGS: 1.5 }],
  ])(
    "in the %s from %o to %o charge comes or goes, and it takes its six main times",
    (simulation, before, after) => {
      const { change } = changed(resting(simulation, before), 0, after);
      const { slow } = adjusted(TEMPO[simulation], pace(change), false);
      const asLong = seconds(simulation, before, after);
      expect(asLong).toBeCloseTo(change.duration * slow, 9);
      expect(asLong).toBeGreaterThan(2);
    },
  );

  it("in a tempo set by hand a glide takes the six main times, too", () => {
    const byHand = { ...TEMPO.junction, slow: 1e6, auto: false };
    expect(seconds("junction", {}, { T: 350 }, byHand)).toBeGreaterThan(50);
  });

  it("a glide does not hurry the charge that is still on its way", () => {
    const lit = changed(resting("crystal", {}), 0, { light: 0.5 }).change;
    const warmer = { ...lit.end.settings, T: 301 };
    const { change } = changeOf(
      lit,
      lit.tau,
      warmer as SettingsOf[Simulation],
      DEFAULTS,
      TEMPO.crystal,
    );
    expect(change.tau).toBeCloseTo(lit.tau, 9);
    expect(change.isGlide).toBe(false);
  });
});

describe("any process", () => {
  it.each(CHANGES)(
    "in the %s from %o to %o begins at what was shown and ends in the steady state",
    (simulation, before, after) => {
      const from = resting(simulation, before);
      const { change } = changed(from, 0, after);
      const steady = resting(simulation, { ...before, ...after }).end;
      expect(change.at(-1)).toBe(from.end);
      expect(change.at(0)).toBe(from.end);
      expect(change.at(Infinity)).toBe(change.end);
      // At a metal all is at its end at once: there the duration is 0.
      const { tau, duration } = change;
      expect(change.at(tau === 0 ? 1e-12 : duration)).toBe(change.end);
      expect(plain(change.end)).toEqual(plain(steady));
    },
  );

  it.each(CHANGES)(
    "in the %s from %o to %o ends without a jump",
    (simulation, before, after) => {
      const { change } = changed(resting(simulation, before), 0, after);
      if (change.tau === 0) return;
      const last = change.at(change.duration * (1 - 1e-6));
      expect(last).not.toBe(change.end);
      expectClose(last.settings, change.end.settings, 1e-3, 1e-3);
      expectClose(last.values, change.end.values, 1e-3, 1e-12);
    },
  );

  it.each(CHANGES)(
    "in the %s from %o to %o is not altered by a change that alters nothing",
    (simulation, before, after) => {
      const { change } = changed(resting(simulation, before), 0, after);
      const t = 0.7 * change.tau;
      const same = changed(change, t, {});
      expect(same).toEqual({ begins: "nothing", change });
      expect(same.change.at(t)).toBe(change.at(t));
    },
  );

  it.each(CHANGES)(
    "in the %s from %o to %o goes on from the moment when another one comes",
    (simulation, before, after) => {
      const { change } = changed(resting(simulation, before), 0, after);
      const t = 0.7 * change.tau;
      const next = changed(change, t, { T: 330 });
      expect(next.begins).toBe("process");
      expect(next.change.at(0)).toBe(change.at(t));
    },
  );

  it.each([
    ["bipolar", { UBE: 0.6 }, { UBE: 0.7 }, "UBE", "jC"],
    ["bipolar", {}, { UCE: 0.1 }, "UCE", "jC"],
    ["mosfet", {}, { UGS: 1.5 }, "UGS", "ID"],
    ["junction", { U: 0.6 }, { U: -5 }, "U", "j"],
    ["junction", {}, { U: 0.6 }, "U", "j"],
    ["crystal", { light: 1, U: 5 }, { U: 1 }, "U", "j"],
  ] as const)(
    "in the %s from %o to %o hardly notices a change of 10 nV",
    (simulation, before, after, voltage, current) => {
      const { change } = changed(resting(simulation, before), 0, after);
      const { tau } = change;
      const end = change.end.settings as unknown as Record<string, number>;
      const jOf = (state: State) => state.values[current]!;
      const later = Array.from({ length: 24 }, (_, i) => (i * tau) / 4);
      const greatest = Math.max(
        ...later.map((t) => Math.abs(jOf(change.at(t)))),
      );
      for (const at of [0.02, 0.3, 1, 2].map((part) => part * tau)) {
        const nudge = { [voltage]: end[voltage] + 1e-8 };
        const nudged = changed(change, at, nudge).change;
        for (const t of later) {
          const off = jOf(nudged.at(t)) - jOf(change.at(at + t));
          expect(Math.abs(off)).toBeLessThan(0.025 * greatest);
        }
      }
    },
  );
});

it.each<[Simulation, Given, Given]>([
  ["crystal", { light: 1, tau0: 1e-4 }, { T: 350 }],
  ["junction", { U: 0.6, tau0: 1e-4 }, { T: 350 }],
  ["junction", { light: 1, U: 0.4, tau0: 1e-5 }, { tau0: 1e-4 }],
  ["junction", { U: -8 }, { U: -2 }],
])(
  "in the %s from %o to %o nature needs another time, so nothing lags behind",
  (simulation, before, after) => {
    const from = resting(simulation, before);
    const settings = { ...from.end.settings, ...after };
    const tempo = TEMPO[simulation];
    const { change } = changeOf(
      from,
      0,
      settings as SettingsOf[Simulation],
      DEFAULTS,
      tempo,
    );
    expect(change.isGlide).toBe(true);
    for (const part of [0.05, 0.2, 0.5, 0.8]) {
      const { values, settings } = change.at(part * change.duration);
      const steady = solved(
        simulation,
        settings as SettingsOf[Simulation],
        DEFAULTS,
      );
      expectClose(values, steady.values, 0.01, 1e-12);
    }
  },
);

describe("light, voltage and temperature together", () => {
  const MOMENTS = [0.001, 0.02, 0.1, 0.3, 1, 2, 4];

  it.each([
    ["crystal", { U: 1 }, { U: 5, light: 0.5 }, "j"],
    ["junction", { U: 0.6 }, { U: -5 }, "j"],
    ["junction", {}, { light: 0.5, U: 0.4 }, "j"],
    ["bipolar", {}, { UBE: 0.7, UCE: 0.5 }, "jC"],
    ["mosfet", {}, { UGS: 1.5, UDS: 3 }, "ID"],
  ] as const)(
    "in the %s from %o to %o 0.01 K alter nearly nothing, and another change does not interrupt the current",
    (simulation, before, after, current) => {
      const from = resting(simulation, before);
      const { change } = changed(from, 0, after);
      const { change: warmer } = changed(from, 0, { ...after, T: 300.01 });
      const jOf = (change: Change, part: number) =>
        change.at(part * change.tau).values[current]!;
      const greatest = Math.max(
        ...MOMENTS.map((part) => Math.abs(jOf(change, part))),
      );
      for (const part of MOMENTS) {
        const j = jOf(change, part);
        expect(Math.abs(jOf(warmer, part) - j)).toBeLessThan(1e-3 * greatest);
        const next = changed(change, part * change.tau, { T: 320 }).change;
        expect(Math.abs(jOf(next, 1e-6) - j)).toBeLessThan(1e-3 * greatest);
      }
    },
  );

  const HOT_AND_COLD = [
    [50, 600],
    [600, 50],
    [50, 50],
  ];
  it.each(
    HOT_AND_COLD.flatMap(([from, to]) => [
      ["bipolar", { T: from, UBE: 0.9 }, { T: to, UCE: -5 }] as const,
      ["bipolar", { T: from, type: "pnp" }, { T: to, UBE: 1.1 }] as const,
      ["mosfet", { T: from, UGS: 5 }, { T: to, UGS: -5, UBS: -5 }] as const,
    ]),
  )(
    "in the %s from %o to %o everything is finite and no density negative",
    (simulation, before, after) => {
      const { change } = changed(resting(simulation, before), 0, after);
      for (const part of [...MOMENTS, Infinity]) {
        const state = change.at(part * change.tau);
        for (const [name, value] of Object.entries(state.values))
          expect(value, name).toSatisfy(Number.isFinite);
        if (state.simulation !== "bipolar") continue;
        const { from } = state.regions[0];
        const { to } = state.regions.at(-1)!;
        const places = Array.from(
          { length: 60 },
          (_, i) => from + ((to - from) * i) / 59,
        );
        for (const [name, line] of Object.entries(state.profile(places)))
          for (const value of line as Iterable<number>) {
            expect(value, name).toSatisfy(Number.isFinite);
            if (name === "n" || name === "p")
              expect(value).toBeGreaterThanOrEqual(0);
          }
      }
    },
  );
});

describe("what is there at once", () => {
  it("costs a frame the same however often it was moved, and no process", () => {
    const { change } = changed(resting("mosfet"), 0, { UGS: 1 });
    let now: Change = change;
    for (let i = 1; i <= 20_000; i++)
      now = changed(now, change.duration / 2, { cut: (i % 99) / 99 }).change;
    const { settings } = now.at(change.duration / 2);
    expect(settings).toMatchObject({ cut: (20_000 % 99) / 99 });
  });

  it("the cut moves while a process waits or runs, and does not hold it up", () => {
    const { change } = changed(resting("mosfet"), 0, { UDS: 3 });
    const moved = changed(change, 1e-9, { cut: 0.9 });
    expect(moved.begins).toBe("nothing");
    for (const t of [0, 1e-9, Infinity]) {
      const [before, after] = [change.at(t), moved.change.at(t)];
      expect(after.settings).toEqual({ ...before.settings, cut: 0.9 });
      expect(after.values).toEqual(before.values);
      expect(moved.change.at(t)).toBe(after);
    }
    expect(moved.change.duration).toBe(change.duration);
  });

  it("light that creates no pairs shows its new cone, whatever runs", () => {
    const { change } = changed(resting("crystal"), 0, { U: 5 });
    const t = change.tau;
    const lit = changed(change, t, { light: 1, hnu: 0.8, lamp: 0.2 });
    expect(lit.begins).toBe("nothing");
    const state = lit.change.at(t);
    expect(state).toMatchObject({
      light: { isStrongEnough: false },
      values: change.at(t).values,
    });
    expect(changed(lit.change, t, { lamp: 0.7 }).begins).toBe("nothing");
    expect(changed(lit.change, t, { hnu: 1.5 }).begins).toBe("process");
  });

  it("the picture before a process keeps the light it had", () => {
    const { change } = changed(resting("crystal", { light: 1 }), 0, {
      light: 0,
    });
    const { change: moved } = changed(change, 0, { lamp: 0.1 });
    expect(moved.at(0)).toBe(change.at(0));
  });

  it("another constant is another device", () => {
    const { end } = resting("junction");
    const constants = { ...DEFAULTS, RV: 40 };
    const { begins, change } = changeOf(
      atRest(end),
      0,
      end.settings,
      constants,
    );
    expect(begins).toBe("fade");
    expect(change.end.constants).toBe(constants);
  });
});

it.each<[Simulation, Given, Given, boolean]>([
  ["junction", {}, { U: 0.4 }, true],
  ["junction", { light: 0.2 }, { light: 0.5, T: 320 }, true],
  ["junction", { light: 0.2 }, { lamp: 0.2 }, true],
  ["junction", { U: 0.4 }, { T: 310 }, false],
  ["junction", { U: 0.4 }, { tau0: 1e-6 }, false],
  ["junction", {}, { ND: 1e16, U: 0.4 }, false],
  ["crystal", { U: 1 }, { light: 0.5 }, true],
  ["crystal", { U: 1, light: 0.5 }, { light: 0 }, true],
  ["crystal", {}, { U: 5 }, false],
  ["bipolar", {}, { UBE: 0.7 }, false],
  ["mosfet", {}, { UGS: 2 }, false],
])(
  "in the %s from %o to %o the current over time tells something: %s",
  (simulation, before, after, tells) => {
    const { change } = changed(resting(simulation, before), 0, after);
    expect(change.tellsCurrent).toBe(tells);
    if (tells) expect(change.current).toBeDefined();
  },
);
