import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { framesByHand } from "../../test/frames";
import { GUIDE } from "~/lib/guide";
import { type Settings, settingsWith } from "~/lib/parameters";
import { EFFECTS } from "~/lib/texts/effects";
import { writtenReference } from "~/lib/texts/references";

import type { AppState } from "./app";
import { language } from "./language";
import { appsByHand, now, wait } from "./testing";

const frames = framesByHand();
const open = appsByHand();
const run = (ms: number) => now(() => frames.run(1000 + ms));

const steps = GUIDE.junction;
const indexOf = (key: string) => steps.findIndex((step) => step.key === key);
const settingsOf = (key: string): Settings =>
  settingsWith("junction", steps[indexOf(key)].set);

/** On the way to a step, from the setting of the one before */
function goTo(app: AppState, key: string) {
  while (app.guide.index() < indexOf(key)) now(app.guide.next);
}

const press = (key: string, target: EventTarget = document.body) => {
  const event = new KeyboardEvent("keydown", {
    key,
    altKey: true,
    bubbles: true,
    cancelable: true,
  });
  now(() => target.dispatchEvent(event));
  return event;
};

describe("a step", () => {
  it("glides from what is shown to exactly its setting; what it does not name returns to its start", () => {
    const app = open();
    now(() => app.change({ T: 350, U: -3 }));
    now(app.guide.next);
    const { key } = app.guide.step();
    run(0);
    expect(app.settings()).toMatchObject({ T: 350, U: -3 });
    run(350);
    expect(app.settings()).not.toEqual(settingsOf(key));
    expect(app.settings()).not.toMatchObject({ T: 350 });
    run(700);
    expect(app.settings()).toEqual(settingsOf(key));
    expect(app.link()).not.toContain("T=350");
  });

  it("shows the thought experiment from a contact with a metal, too, once that is gone", () => {
    const app = open();
    now(() => app.change({ metal: true }));
    now(app.guide.apply);
    run(0);
    expect(app.settings()).toMatchObject({ metal: true });
    expect(app.thought()).toBeNull();
    run(400);
    expect(app.settings()).toMatchObject({ metal: false });
    expect(app.thought()).toBe(0);
    run(500);
    run(600);
    expect(app.thought()).toBeCloseTo(0.2, 9);
    now(() => app.change({ metal: true }));
    expect(app.thought()).toBeNull();
    now(() => app.change({ metal: false }));
    expect(app.thought()).toBeNull();
  });

  it("names the pages of the effect it shows, others none", () => {
    const app = open();
    expect(app.guide.reference()).toBeUndefined();
    goTo(app, "reverse");
    expect(app.guide.reference()).toBe(
      writtenReference(EFFECTS.junction.reverse, language()),
    );
  });

  it("is stopped by a change by hand; the next one glides from there", () => {
    const app = open();
    now(() => app.change({ T: 350 }));
    now(app.guide.next);
    run(300);
    now(() => app.change({ U: 0.33 }));
    const stopped = app.settings();
    run(800);
    wait(2000);
    expect(app.settings()).toEqual(stopped);
    now(app.guide.apply);
    run(0);
    expect(app.settings()).toEqual(stopped);
    run(800);
    expect(app.settings()).toEqual(settingsOf(app.guide.step().key));
  });

  it("is complete also if a link opens another simulation on the way", async () => {
    const app = open();
    now(() => app.change({ T: 350, U: -3 }));
    now(app.guide.next);
    run(0);
    run(350);
    const heard = new Promise((done) =>
      addEventListener("hashchange", done, { once: true }),
    );
    location.hash = "#sim=mosfet";
    await heard;
    now(() => {});
    expect(app.simulation()).toBe("mosfet");
    now(() => app.setSimulation("junction"));
    expect(app.settings()).toEqual(settingsOf(app.guide.step().key));
  });

  it("with a setting before it holds there, and its process begins from a steady state", () => {
    const app = open();
    goTo(app, "storage");
    const { before } = app.guide.step();
    expect(before).toBeDefined();
    for (const ms of [350, 700, 1000]) {
      run(ms);
      expect(app.moment()).toBe(app.steady());
    }
    wait(899);
    expect(app.settings()).toMatchObject(before!);
    expect(app.clock.isRunning()).toBe(false);
    wait(1);
    expect(app.settings()).toEqual(settingsOf("storage"));
    expect(app.clock.isRunning()).toBe(true);
    expect(app.current()?.storage).toBeGreaterThan(0);
  });

  /** The step has begun its process, and so many seconds have passed since. */
  function storageFor(app: AppState, seconds: number) {
    goTo(app, "storage");
    for (const ms of [0, 350, 700, 1000]) run(ms);
    wait(900);
    for (let i = 1; i <= 10 * seconds; i++) run(1000 + 100 * i);
  }

  it("shows its process with its chart, however long the text was read before", () => {
    const app = open();
    storageFor(app, 15);
    now(app.guide.showChart);
    // It may begin once more.
    wait(2000);
    for (let i = 1; i <= 10; i++) run(20_000 + 100 * i);
    expect(app.current()?.storage).toBeGreaterThan(0);
  });

  it("shows the current of its process with less motion, too, until something else is set", () => {
    const { matchMedia } = window;
    vi.stubGlobal("matchMedia", (query: string) =>
      query.includes("reduced-motion")
        ? Object.assign(new EventTarget(), { matches: true, media: query })
        : matchMedia.call(window, query),
    );
    const app = open();
    goTo(app, "storage");
    expect(app.clock.isRunning()).toBe(false);
    expect(app.current()?.storage).toBeGreaterThan(0);
    now(() => app.change({ U: -4 }));
    expect(app.current()).toBeNull();
  });

  it("does not begin its process again with its chart while it still runs", () => {
    const app = open();
    storageFor(app, 1);
    const before = app.clock.t();
    expect(before).toBeGreaterThan(0);
    now(app.guide.showChart);
    wait(2000);
    expect(app.clock.t()).toBe(before);
    expect(app.current()?.storage).toBeGreaterThan(0);
  });

  it("keeps constants and shadows, chooses lens and chart, and remembers its place", () => {
    const app = open();
    now(() => app.constants.set("Wg_Si", 1.1));
    now(() => app.shadows.freeze());
    const withChart = steps.findIndex(({ chart }) => chart);
    goTo(app, steps[withChart].key);
    expect(app.chart()).toBe(steps[withChart].chart);
    expect(app.constants.changed()).toEqual({ Wg_Si: 1.1 });
    expect(app.shadows.list()).toHaveLength(1);
    now(() => app.setSimulation("crystal"));
    expect(app.guide.index()).toBe(0);
    now(app.guide.back);
    expect(app.guide.index()).toBe(0);
    now(() => app.setSimulation("junction"));
    expect(app.guide.index()).toBe(withChart);
    expect(app.settings()).toEqual(settingsOf(steps[withChart].key));
  });
});

describe("the keys", () => {
  const input = document.createElement("input");
  afterEach(() => input.remove());

  it("Alt with an arrow goes on, while the guide is open, but not in a field", () => {
    const app = open();
    expect(press("ArrowRight").defaultPrevented).toBe(false);
    expect(app.guide.index()).toBe(0);
    now(() => app.panels.show("guide", { still: true }));
    expect(press("ArrowRight").defaultPrevented).toBe(true);
    expect(app.guide.index()).toBe(1);
    document.body.append(input);
    expect(press("ArrowLeft", input).defaultPrevented).toBe(false);
    expect(app.guide.index()).toBe(1);
    input.type = "range";
    expect(press("ArrowLeft", input).defaultPrevented).toBe(true);
    expect(app.guide.index()).toBe(0);
  });
});

describe("the panels", () => {
  type Name = "measure" | "map" | "guide";
  const show = (app: AppState, name: Name) =>
    now(() => app.panels.show(name, { still: true }));
  const areOpen = (app: AppState, names: Name[]) =>
    expect.poll(app.panels.open).toEqual(names);

  it("two are open where there is room, the oldest gives way", async () => {
    await page.viewport(1680, 900);
    const app = open();
    expect(app.panels.open()).toEqual(["measure"]);
    show(app, "map");
    show(app, "guide");
    expect(app.panels.open()).toEqual(["map", "guide"]);
  });

  it("where there is room for two, the guide comes back beside the other one", async () => {
    await page.viewport(1680, 900);
    const app = open();
    now(() => app.panels.hide("measure", { still: true }));
    show(app, "guide");
    show(app, "map");
    goTo(app, steps[steps.findIndex(({ chart }) => chart)].key);

    now(app.guide.showChart);
    await areOpen(app, ["map", "measure"]);
    now(() => app.panels.hide("measure"));
    await areOpen(app, ["map", "guide"]);

    // The one closed and opened again beside the chart counts as another.
    now(() => app.panels.hide("guide"));
    now(() => app.panels.hide("map"));
    show(app, "guide");
    show(app, "map");
    now(app.guide.showChart);
    await areOpen(app, ["map", "measure"]);
    now(() => app.panels.hide("map"));
    await areOpen(app, ["measure"]);
    show(app, "map");
    now(() => app.panels.hide("measure"));
    await areOpen(app, ["map"]);
  });

  it.each(["measure", "map"] as const)(
    "where there is room for one, the guide comes back once %s is closed that was opened from the header",
    async (name) => {
      await page.viewport(390, 844);
      const app = open();
      show(app, "guide");
      now(() => app.panels.button(name).onClick());
      await areOpen(app, [name]);
      now(() => app.panels.panel(name).onClose());
      await areOpen(app, ["guide"]);
      now(() => app.panels.button("guide").onClick());
      await areOpen(app, []);
      now(() => app.panels.button(name).onClick());
      await areOpen(app, [name]);
      now(() => app.panels.panel(name).onClose());
      await areOpen(app, []);
    },
  );

  it("where there is room for one, the chart takes the guide's place until it is closed", async () => {
    await page.viewport(1100, 800);
    const app = open();
    show(app, "map");
    show(app, "guide");
    expect(app.panels.open()).toEqual(["guide"]);
    expect(app.guide.offersChart()).toBe(false);
    goTo(app, steps[steps.findIndex(({ chart }) => chart)].key);
    expect(app.guide.offersChart()).toBe(true);

    now(app.guide.showChart);
    expect(app.settings()).toEqual(settingsOf(app.guide.step().key));
    await areOpen(app, ["measure"]);
    expect(app.guide.offersChart()).toBe(false);
    now(() => app.panels.hide("measure"));
    await areOpen(app, ["guide"]);

    now(app.guide.showChart);
    await areOpen(app, ["measure"]);
    show(app, "map");
    now(() => app.panels.hide("map"));
    await areOpen(app, []);
  });
});
