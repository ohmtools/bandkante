import { createRoot, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { captureArtifact } from "../../test/capture";
import { framesByHand } from "../../test/frames";
import { INITIAL } from "~/lib/parameters";

import { type AppState, createApp } from "./app";

const frames = framesByHand();

let dispose = () => {};
beforeEach(async () => {
  await page.viewport(1440, 900);
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("bandkante:intro", "true");
  history.replaceState(null, "", " ");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  dispose();
  vi.useRealTimers();
});

function open(hash = ""): AppState {
  dispose();
  history.replaceState(null, "", hash || " ");
  const app = createRoot((end) => {
    dispose = end;
    return createApp();
  });
  flush();
  return app;
}
const now = (act: () => void) => {
  act();
  flush();
};
const wait = (ms: number) => now(() => void vi.advanceTimersByTime(ms));

describe("the settings", () => {
  it("are kept for each simulation, and the first visit begins with the junction", () => {
    const app = open();
    expect(app.simulation()).toBe("junction");
    now(() => app.change({ U: 0.45 }));
    now(() => app.setSimulation("mosfet"));
    expect(app.settings()).toEqual(INITIAL.mosfet);
    expect(app.moment().simulation).toBe("mosfet");
    now(() => app.setSimulation("junction"));
    expect(app.settings()).toMatchObject({ U: 0.45 });
    expect(app.steady().settings).toBe(app.settings());
  });

  it("move back while a constant forbids them, and are there again once it is reset", () => {
    const app = open();
    now(() => app.change({ U: 0.95, NA: 1e19, ND: 1e19 }));
    const before = app.settings();
    now(() => app.constants.set("jMax", 1));
    expect(app.settings()).not.toEqual(before);
    now(() => app.constants.reset("jMax"));
    expect(app.settings()).toEqual(before);
  });
});

describe("the address", () => {
  it("follows a change after a moment, once, without a new entry", () => {
    const app = open();
    const replace = vi.spyOn(history, "replaceState");
    now(() => app.change({ U: 0.1 }));
    now(() => app.change({ U: 0.2 }));
    expect(app.link()).toContain("&U=0.2&");
    wait(250);
    expect(location.hash).toBe(app.link());
    now(() => app.change({ U: 0.3 }));
    now(() => app.change({ U: 0.2 }));
    wait(1000);
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

it("while nothing runs a frame moves the particles only", async () => {
  const app = open();
  const { artifact } = await captureArtifact(() => {
    for (let i = 0; i < 60; i++) now(() => frames.run(1000 + 16 * i));
  });
  expect(app.particles()).toBeDefined();
  expect(artifact).toHaveNoWaste();
  expect(artifact).toStayWithinRerunBudget(0);
});
