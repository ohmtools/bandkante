import { describe, expect, it } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { INITIAL, type Settings } from "~/lib/parameters";
import { type Swarm, swarmOf } from "~/lib/particles";
import type { SettingsOf, Simulation } from "~/lib/settings";

import {
  after,
  begun,
  currentShown,
  isRunning,
  momentOf,
  particlesOf,
  type Run,
  stepped,
  withLessMotion,
} from "./run";
import { type Tempo, TEMPO } from "./tempo";

type Given<S extends Simulation> = Partial<SettingsOf[S]>;

const start = <S extends Simulation>(
  simulation: S,
  given: Given<S> = {},
  lessMotion = false,
) =>
  begun(
    undefined,
    { ...(INITIAL[simulation] as Settings), ...given } as Settings,
    DEFAULTS,
    {
      simulation,
      lessMotion,
    },
  );

const changed = (run: Run, given: Given<Simulation>, constants = DEFAULTS) => {
  const { simulation, settings } = run.change.end;
  return begun(run, { ...settings, ...given } as Settings, constants, {
    simulation,
    lessMotion: run.lessMotion,
  });
};

const FRAME = 1 / 60;

function later(run: Run, seconds: number, tempo: Tempo) {
  let next = run;
  for (let t = 0; t < seconds - 1e-9; t += FRAME)
    next = after(next, FRAME, tempo);
  return next;
}

function steps(run: Run, count: number, tempo: Tempo) {
  let next = run;
  for (let i = 0; i < Math.abs(count); i++)
    next = stepped(next, count > 0 ? 1 : -1, tempo);
  return next;
}

const tempo = TEMPO.junction;
/** Everything that is seen */
const picture = (run: Run) => ({
  values: momentOf(run).values,
  settings: momentOf(run).settings,
  ...particlesOf(run),
});

describe("the clock", () => {
  it("adds a frame to both times, each by its own factor", () => {
    const run = after(changed(start("junction"), { U: 0.5 }), 0.02, {
      ...tempo,
      particles: 4,
    });
    expect(run.t).toBeCloseTo(0.02 / 5e4, 15);
    expect(run.particles).toBeCloseTo(0.08, 9);
  });

  it("does not jump after a frame of 5 s", () => {
    const run = after(changed(start("junction"), { U: 0.5 }), 5, tempo);
    expect(run.t).toBeCloseTo(0.1 / 5e4, 15);
    expect(run.particles).toBeCloseTo(0.1, 9);
  });

  it.each([0, 0.05, 0.3, 0.77])(
    "as many steps back as forward lead to the same picture, %d s after a change",
    (seconds) => {
      const run = later(
        changed(later(start("junction"), 1, tempo), { U: 0.5 }),
        seconds,
        tempo,
      );
      const before = picture(run);
      for (const count of [3, -40, 7]) {
        const away = steps(run, count, tempo);
        expect(away.t).toBeCloseTo(run.t + (count * 0.05) / 5e4, 12);
        expect(picture(away)).not.toEqual(before);
        const back = steps(away, -count, tempo);
        expect(back.t).toBeCloseTo(run.t, 15);
        expect(back.particles).toBe(run.particles);
        expect(picture(back).carriers).toEqual(before.carriers);
        expect(picture(back).flashes).toEqual(before.flashes);
      }
    },
  );

  it("before the change the device stands still and the carriers go on backwards", () => {
    const rest = later(start("junction", { U: 0.4 }), 3, tempo);
    const run = steps(changed(rest, { U: 0.5 }), -5, tempo);
    expect(run.t).toBeLessThan(0);
    expect(momentOf(run)).toBe(rest.change.end);
    expect(particlesOf(run)).toEqual(particlesOf(steps(rest, -5, tempo)));
  });

  it("waits at the beginning with the picture of before", () => {
    const rest = later(start("bipolar"), 3, TEMPO.bipolar);
    const run = changed(rest, { UBE: 0.7 });
    expect(run.t).toBe(0);
    expect(momentOf(run)).toBe(momentOf(rest));
    expect(particlesOf(run)).toEqual(particlesOf(rest));
    expect(isRunning(run)).toBe(true);
  });

  it("shows the same object as long as nothing changes", () => {
    const ended = later(changed(start("junction"), { U: 0.5 }), 4, tempo);
    expect(isRunning(ended)).toBe(false);
    expect(momentOf(ended)).toBe(ended.change.end);
    expect(momentOf(after(ended, FRAME, tempo))).toBe(momentOf(ended));
  });

  it("in real time a process ends between two frames", () => {
    const run = changed(start("junction"), { U: 0.5 });
    const next = after(run, FRAME, { ...tempo, slow: 1 });
    expect(momentOf(next)).toBe(run.change.end);
  });

  it("a new slow motion goes on from the moment", () => {
    const run = later(changed(start("junction"), { U: 0.5 }), 0.5, tempo);
    const next = after(run, 0.05, { ...tempo, slow: 1e6 });
    expect(next.t).toBeCloseTo(run.t + 0.05 / 1e6, 15);
  });
});

describe("numbers and texts follow", () => {
  it("about ten times a second", () => {
    let run = start("junction");
    let count = 0;
    for (let i = 0; i < 300; i++) {
      run = after(run, FRAME, tempo);
      if (run.isForText) count++;
    }
    expect(count).toBeGreaterThanOrEqual(40);
    expect(count).toBeLessThanOrEqual(55);
  });

  it("at the beginning, with every step and with the first picture of the end", () => {
    let run = changed(start("junction"), { U: 0.5 });
    expect(run.isForText).toBe(true);
    expect(stepped(run, 1, tempo).isForText).toBe(true);
    while (isRunning(run)) run = after(run, FRAME, tempo);
    expect(run.isForText).toBe(true);
    expect(after(run, FRAME, tempo).isForText).toBe(false);
  });
});

it("numbers, texts and flows of the carriers keep their pace while a slider is dragged, though each of its values begins a process", () => {
  let run = changed(start("junction"), { U: 0.5 });
  expect(run.isForText).toBe(true);
  let count = 0;
  const swarms = new Set([run.swarm]);
  for (let i = 0; i < 60; i++) {
    run = after(run, FRAME, tempo);
    if (run.isForText) count++;
    run = changed(run, { U: 0.5 + i / 1000 });
    expect(run.isForText).toBe(false);
    swarms.add(run.swarm);
  }
  expect(count).toBeGreaterThanOrEqual(8);
  expect(count).toBeLessThanOrEqual(11);
  expect(swarms.size).toBeLessThanOrEqual(count + 1);

  const last = run.swarm;
  run = later(run, 0.12, tempo);
  expect(run.swarm).not.toBe(last);
  expect(run.followed).toBe(run.change.end);
});

it.each<[Simulation, Given<Simulation>, Given<Simulation>[]]>([
  [
    "crystal",
    { light: 0.5, hnu: 1.5 },
    [{ hnu: 1.2 }, { hnu: 1 }, { hnu: 0.9 }],
  ],
  ["mosfet", { UGS: 3 }, [{ UGS: 2 }, { UGS: 0 }, { cut: 0.3 }]],
])(
  "in the %s the carriers follow a drag also where its last move is only shown",
  (simulation, before, moves) => {
    const tempo = TEMPO[simulation];
    let run = later(start(simulation, before), 1, tempo);
    for (const move of moves) run = after(changed(run, move), FRAME, tempo);
    const flowsIn = ({ passing }: Swarm) =>
      passing.at(-1)!.flows.map(({ name, count }) => [name, count]);
    expect(flowsIn(later(run, 1, tempo).swarm)).toEqual(
      flowsIn(swarmOf(run.change.end)),
    );
  },
);

describe("another device", () => {
  it("is there at once, its carriers fade in within half a second at any slow motion", () => {
    const fast = { ...tempo, slow: 1 };
    let run = changed(later(start("crystal"), 1, fast), { ND: 1e17 });
    expect(momentOf(run)).toBe(run.change.end);
    const opacity = () => particlesOf(run).carriers[0].opacity;
    expect(opacity()).toBe(0.25);
    run = after(run, 0.1, fast);
    expect(opacity()).toBeCloseTo(0.4, 9);
    run = changed(run, { U: 1 });
    expect(opacity()).toBeCloseTo(0.4, 9);
    run = later(run, 0.42, fast);
    expect(opacity()).toBe(1);
  });

  it("another simulation is at rest", () => {
    const run = begun(start("junction"), INITIAL.mosfet, DEFAULTS, {
      simulation: "mosfet",
      lessMotion: false,
    });
    expect(isRunning(run)).toBe(false);
    expect(particlesOf(run).carriers[0].opacity).toBe(1);
  });
});

describe("with less motion", () => {
  const settled = () => changed(start("junction", {}, true), { U: 0.5 });

  it("a change is at its end at once, and stays there", () => {
    const run = settled();
    expect(momentOf(run)).toBe(run.change.end);
    expect(after(run, FRAME, tempo)).toBe(run);
    expect(particlesOf(run).flashes).toEqual([]);
    expect(currentShown(run)).toBeNull();
  });

  it("the first step back shows something, as many forward the end again", () => {
    const run = settled();
    const back = steps(run, -5, { ...tempo, slow: 5e3 });
    expect(momentOf(back).values.j).not.toBe(momentOf(run).values.j);
    expect(currentShown(back)).toBe(run.change);
    expect(back.particles).toBe(run.particles);
    const again = steps(back, 5, { ...tempo, slow: 5e3 });
    expect(momentOf(again)).toBe(run.change.end);
    expect(currentShown(again)).toBeNull();
    expect(momentOf(after(back, 0, tempo))).toBe(run.change.end);
  });

  it("the same settings give the same picture", () => {
    const run = start("crystal", { U: 3, light: 0.5 }, true);
    const back = changed(changed(run, { U: 0, T: 500 }), { U: 3, T: 300 });
    expect(particlesOf(back)).toEqual(particlesOf(run));
  });

  it("is followed at once", () => {
    const run = later(changed(start("junction"), { U: 0.5 }), 0.3, tempo);
    const still = withLessMotion(run, true);
    expect(momentOf(still)).toBe(run.change.end);
    expect(withLessMotion(still, true)).toBe(still);
    const moving = after(withLessMotion(still, false), FRAME, tempo);
    expect(momentOf(moving)).toBe(run.change.end);
    expect(moving.particles).toBeGreaterThan(run.particles);
  });
});

it("the current over time stands half as long again as the process lasts", () => {
  let run = changed(start("junction"), { U: 0.5 });
  const { change } = run;
  expect(currentShown(run)).toBe(change);
  const at = (part: number) =>
    currentShown({ ...run, t: part * change.duration });
  expect(at(0.5)).toBe(change);
  expect(at(1.49)).toBe(change);
  expect(at(1.51)).toBeNull();
  run = changed(run, { T: 310 });
  expect(currentShown(run)).toBeNull();
});
