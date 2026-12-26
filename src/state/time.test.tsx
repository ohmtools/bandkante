import { createEffect, createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { captureArtifact } from "../../test/capture";
import { framesByHand } from "../../test/frames";
import { DEVICES } from "~/lib/devices";

import { appsByHand, now, wait } from "./testing";

const frames = framesByHand();
const open = appsByHand();

let time = 1000;
beforeEach(() => void (time = 1000));
/** So many frames of 16 ms */
const run = (count: number) => {
  for (let i = 0; i < count; i++) now(() => frames.run((time += 16)));
};

describe("the clock", () => {
  it("shows a change from what was there to what the settings lead to", () => {
    const app = open();
    run(1);
    const before = app.moment();
    now(() => app.change({ U: 0.6 }));
    expect(app.clock.isRunning()).toBe(true);
    expect(app.settings()).toMatchObject({ U: 0.6 });
    expect(app.steady().settings).toMatchObject({ U: 0.6 });
    run(1);
    expect(app.moment()).not.toBe(before);
    run(2000);
    expect(app.clock.isRunning()).toBe(false);
    expect(app.moment()).toBe(app.steady());
    expect(app.numbers()).toBe(app.steady());
  });

  it("stands in the pause, and steps there", () => {
    const app = open();
    now(() => app.change({ U: 0.6 }));
    now(app.clock.toggle);
    run(5);
    expect(app.clock.t()).toBe(0);
    const before = app.clock.particles();
    now(() => app.clock.step(1));
    const { step, slow, particles } = app.tempo.now();
    expect(app.clock.t()).toBeCloseTo(step / slow, 18);
    expect(app.clock.particles()).toBeCloseTo(before + step * particles, 8);
    now(() => app.clock.step(-1));
    expect(app.clock.t()).toBe(0);
    expect(app.clock.particles()).toBe(before);
    now(app.clock.toggle);
    run(5);
    expect(app.clock.t()).toBeGreaterThan(0);
  });

  it("numbers say in the pause what the picture shows, whenever it comes", () => {
    for (const frames of [2, 3, 5, 8, 11]) {
      const app = open();
      now(() => app.change({ U: 0.6 }));
      run(frames);
      now(app.clock.toggle);
      expect(app.numbers()).toBe(app.moment());
      expect(app.clock.read()).toBe(app.clock.t());
      now(() => app.change({ U: 0.5 }));
      expect(app.numbers()).toBe(app.moment());
      expect(app.clock.read()).toBe(0);
    }
  });

  it("another simulation is there in its steady state", () => {
    const app = open();
    now(() => app.change({ U: 0.6 }));
    run(3);
    now(() => app.setSimulation("mosfet"));
    expect(app.clock.isRunning()).toBe(false);
    expect(app.moment()).toBe(app.steady());
  });

  it("the slow motion follows a change, but only what is set by hand is stored", () => {
    const app = open();
    const { slow } = app.tempo.now();
    now(() => app.change({ tau0: 1e-3, U: 0.6 }));
    expect(app.tempo.now().slow).not.toBe(slow);
    expect(localStorage.getItem("bandkante:tempo")).toBeNull();
    now(() => app.tempo.set({ ...app.tempo.now(), slow: 1e6, auto: false }));
    expect(localStorage.getItem("bandkante:tempo")).toContain("1000000");
    now(() => app.change({ U: 0.1 }));
    expect(app.tempo.now().slow).toBe(1e6);
    expect(open().tempo.now().slow).toBe(1e6);
  });
});

it("the effect is the stored charge as long as it flows off, in the pause, too", () => {
  const app = open("#sim=junction&U=0.6");
  now(app.clock.toggle);
  now(() => app.change({ U: -5 }));
  expect(app.effect()).toBe("storage");
  now(() => app.clock.step(1));
  expect(app.effect()).toBe("storage");
  now(app.clock.toggle);
  run(2000);
  expect(app.effect()).toBe("reverse");
  now(() => app.setSimulation("mosfet"));
  expect(app.effect()).toBe(app.steady().case);
});

it("a tab that was hidden does not jump, nor does the thought experiment", () => {
  localStorage.removeItem("bandkante:intro");
  const app = open();
  now(() => app.change({ U: 0.6 }));
  run(1);
  time += 5000;
  run(1);
  expect(app.thought()).toBeCloseTo(0.1, 9);
  const { slow, particles } = app.tempo.now();
  expect(app.clock.t()).toBeCloseTo(0.1 / slow, 15);
  expect(app.clock.particles()).toBeCloseTo(0.1 * particles, 9);
});

describe("the thought experiment", () => {
  it("stands at the first visit of the junction only, for 2 s", () => {
    localStorage.removeItem("bandkante:intro");
    let app = open("#sim=crystal");
    expect(app.thought()).toBeNull();
    now(() => app.setSimulation("junction"));
    expect(app.thought()).toBe(0);
    run(1);
    run(120);
    expect(app.thought()).toBeCloseTo(1.92, 5);
    run(10);
    expect(app.thought()).toBeNull();
    app = open();
    expect(app.thought()).toBeNull();
  });

  it("comes back with as many steps back as led over its beginning and its end", () => {
    localStorage.removeItem("bandkante:intro");
    const app = open();
    run(4);
    const steps = (count: number, direction: 1 | -1) => {
      for (let i = 0; i < count; i++) now(() => app.clock.step(direction));
    };
    const before = app.thought()!;
    steps(60, 1);
    expect(app.thought()).toBeNull();
    steps(60, -1);
    expect(app.thought()).toBeCloseTo(before, 9);
    steps(3, -1);
    expect(app.thought()).toBe(0);
    steps(3, 1);
    expect(app.thought()).toBeCloseTo(before, 9);
  });
});

it("a change that only glides is over after 2 s, one that stores charge is not", () => {
  const app = open("#sim=junction");
  run(1);
  now(() => app.change({ T: 350 }));
  run(100);
  expect(app.clock.isRunning()).toBe(true);
  run(30);
  expect(app.clock.isRunning()).toBe(false);
  now(() => app.change({ U: 0.7 }));
  run(130);
  expect(app.clock.isRunning()).toBe(true);
});

describe("less motion", () => {
  beforeEach(() => {
    const { matchMedia } = window;
    vi.stubGlobal("matchMedia", (query: string) =>
      query.includes("reduced-motion")
        ? Object.assign(new EventTarget(), { matches: true, media: query })
        : matchMedia.call(window, query),
    );
  });

  it("shows where a change leads, and a step of the guide, at once", () => {
    localStorage.removeItem("bandkante:intro");
    const app = open();
    expect(app.thought()).toBeNull();
    now(() => app.change({ U: 0.6 }));
    expect(app.moment()).toBe(app.steady());
    expect(frames.areWaited()).toBe(false);
    while (!app.guide.step().before) now(app.guide.next);
    expect(app.settings()).toMatchObject(app.guide.step().set);
    wait(1000);
    expect(app.settings()).toMatchObject(app.guide.step().set);
  });
});

describe("what a frame computes", () => {
  let end = () => {};
  afterEach(() => end());

  it("nothing but the particles while no process runs", async () => {
    const app = open();
    run(1);
    const { artifact } = await captureArtifact(() => run(60));
    expect(app.particles()).toBeDefined();
    expect(artifact).toHaveNoWaste();
    expect(artifact).toStayWithinRerunBudget(0);
  });

  it("the moment only while one runs: no settings, no link, no steady state, no tempo", async () => {
    const app = open();
    const runs = { moment: 0, numbers: 0, others: 0 };
    createRoot((dispose) => {
      end = dispose;
      createEffect(app.moment, () => void runs.moment++);
      createEffect(app.numbers, () => void runs.numbers++);
      createEffect(
        () => [
          app.settings(),
          app.link(),
          app.steady(),
          app.tempo.now(),
          app.status.kind(),
          app.presets.present(),
          app.shadows.states(),
          app.guide.step(),
          app.current(),
          app.effect(),
          app.clock.isRunning(),
        ],
        () => void runs.others++,
      );
    });
    now(() => app.change({ U: 0.6 }));
    run(1);
    Object.assign(runs, { moment: 0, numbers: 0, others: 0 });
    const { artifact } = await captureArtifact(() => run(30));
    expect(app.clock.isRunning()).toBe(true);
    expect(runs.moment).toBe(30);
    expect(runs.numbers).toBeGreaterThanOrEqual(3);
    expect(runs.numbers).toBeLessThanOrEqual(6);
    expect(runs.others).toBe(0);
    expect(artifact).toHaveNoWaste();
  });

  it("the particles once in a frame, also while a slider is dragged, and at once in the pause", () => {
    const app = open();
    run(1);
    const swarms = new Set([app.particles()]);
    for (let i = 1; i <= 10; i++) {
      now(() => app.change({ U: i / 50 }));
      swarms.add(app.particles());
      run(1);
      swarms.add(app.particles());
    }
    expect(swarms.size).toBe(11);
    now(app.clock.toggle);
    const before = app.particles();
    now(() => app.change({ ND: 1e17 }));
    expect(app.particles()).not.toEqual(before);
    now(() => app.setSimulation("mosfet"));
    expect(app.particles()).not.toEqual(before);
  });

  it("a step of a slider solves the device once", () => {
    const app = open();
    const solve = vi.spyOn(DEVICES.junction, "solve");
    for (let i = 1; i <= 10; i++) {
      now(() => app.change({ U: i / 50 }));
      now(() => frames.run((time += 16)));
    }
    expect(solve).toHaveBeenCalledTimes(10);
  });
});
