import { beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import type { Values } from "~/lib/parameters";
import { now } from "~/state/testing";
import { captureArtifact } from "../../../test/capture";

import Bench from "./bench";
import { TimeSlot } from "./time-slot";

const MINI: [number, number] = [744, 1133];
const MINI_TURNED: [number, number] = [1133, 577];

beforeEach(() => page.viewport(1440, 900));

const renderBench = async (hash = "#sim=junction", width = "auto") => {
  const app = renderInApp(hash, () => (
    <div
      style={{
        width,
        height: "100dvh",
        display: "flex",
        "flex-flow": "column",
      }}
    >
      <TimeSlot />
      <Bench />
    </div>
  ));
  await expect
    .element(page.getByRole("img", { name: /^Effekt/ }))
    .toBeVisible();
  return app;
};

const button = (name: string | RegExp) => page.getByRole("button", { name });
const setup = () => page.getByRole("dialog", { name: "Aufbau" });
const photon = () => page.getByRole("dialog", { name: "Photonenenergie" });
const names = (role: "slider" | "button") =>
  page
    .getByRole(role)
    .elements()
    .map((one) => one.getAttribute("aria-label") ?? one.textContent);

test("each simulation has its sliders, in the order of Tab: setup, handles, sources", async () => {
  const app = await renderBench("#sim=crystal");
  const sliders = {
    crystal: [
      "Temperatur",
      "Donatoren",
      "Licht",
      "Akzeptoren",
      "Länge des Stabs ziehen",
      "Spannung",
    ],
    junction: [
      "Temperatur",
      "p-Gebiet",
      "Licht",
      "n-Gebiet",
      "Weite des p-Gebiets ziehen",
      "Weite des n-Gebiets ziehen",
      "Spannung",
    ],
    bipolar: [
      "Temperatur",
      "Emitter",
      "Basis",
      "Kollektor",
      "Weite des Emitters ziehen",
      "Weite der Basis ziehen",
      "Weite des Kollektors ziehen",
      "Basis–Emitter",
      "Kollektor–Emitter",
    ],
    mosfet: [
      "Temperatur",
      "Substrat",
      "Gate",
      "Oxid",
      "Kanallänge ziehen",
      "Substrat–Source",
      "Drain–Source",
    ],
  } as const;
  for (const [simulation, expected] of Object.entries(sliders)) {
    now(() => app.setSimulation(simulation as keyof typeof sliders));
    await expect
      .poll(() => names("slider").filter((name) => !/kopf|Schnitt/.test(name)))
      .toEqual(expected);
  }
});

test("a contact of metal has no doping, no width and no handle, and its menu keeps the focus", async () => {
  const app = await renderBench();
  await userEvent.click(
    page.getByRole("button", { name: "p-Gebiet", exact: true }),
  );
  await userEvent.click(page.getByRole("menuitemradio", { name: "Metall" }));
  expect((app.settings() as Values).metal).toBe(true);
  const all = [...names("slider"), ...names("button")].join();
  expect(all).not.toMatch(/p-Gebiet/);
  await expect
    .element(page.getByRole("button", { name: "Metall" }))
    .toHaveFocus();
});

test("space, comma and period are the clock's wherever the focus is, but in a field and with Ctrl", async () => {
  const app = await renderBench();
  const isPaused = () => app.clock.isPaused();
  await userEvent.click(page.getByRole("slider", { name: "Temperatur" }));
  await userEvent.keyboard(" ");
  expect(isPaused()).toBe(true);
  const before = app.clock.particles();
  await userEvent.keyboard(".");
  expect(app.clock.particles()).toBeGreaterThan(before);
  await userEvent.keyboard(",");
  expect(app.clock.particles()).toBeCloseTo(before, 9);
  await userEvent.keyboard("{Control>}.{/Control}");
  expect(app.clock.particles()).toBeCloseTo(before, 9);
  await userEvent.click(button(/^Temperatur: /));
  await userEvent.keyboard(" ");
  expect(isPaused()).toBe(true);
  await userEvent.keyboard("{Escape} ");
  // On a button the space presses it.
  expect(isPaused()).toBe(true);
  await expect
    .element(page.getByRole("textbox", { name: "Temperatur" }))
    .toBeVisible();
});

test("a popup of the setup that is open takes the setup along behind its button, and stays on the way back", async () => {
  await page.viewport(...MINI);
  await renderBench();
  await expect.element(button("Aufbau")).not.toBeInTheDocument();
  await userEvent.click(button("Licht, Photonenenergie"));
  await expect.element(photon()).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await page.viewport(...MINI_TURNED);
    await expect.element(setup()).toBeVisible();
    await expect.element(photon()).toBeVisible();
    await page.viewport(...MINI);
    await expect.element(setup()).not.toBeInTheDocument();
    await expect.element(photon()).toBeVisible();
  }
});

test("a setup with nothing open in it goes behind its button closed, and gives it the focus", async () => {
  await page.viewport(...MINI);
  await renderBench();
  (
    page.getByRole("slider", { name: "Temperatur" }).element() as HTMLElement
  ).focus();
  await page.viewport(...MINI_TURNED);
  await expect.element(button("Aufbau")).toHaveFocus();
  expect(setup().elements()).toEqual([]);
});

test.for(["Temperatur", "n-Gebiet"])(
  "what is typed stays as the device is turned: %s",
  async (name) => {
    await page.viewport(...MINI);
    await renderBench();
    await userEvent.click(button(new RegExp(`^${name}: `)));
    await userEvent.keyboard("31");
    const field = page.getByRole("textbox", { name });
    for (const size of [MINI_TURNED, MINI, MINI_TURNED]) {
      await page.viewport(...size);
      await expect.element(field).toHaveFocus();
      expect(field.element()).toHaveValue("31");
    }
  },
);

test("the time controls stand in the header where it has room, on the bench else", async () => {
  await renderBench();
  const isOnBench = () =>
    document.querySelector(".bench")!.contains(button("Pause").element());
  expect(isOnBench()).toBe(false);
  await page.viewport(834, 1194);
  await expect.poll(isOnBench).toBe(true);
});

test("a process runs no control again: they follow the settings", async () => {
  const app = await renderBench("#sim=junction&U=0.4");
  now(() => app.change({ U: 0.6 }));
  const frames = async () => {
    for (let i = 0; i < 20; i++)
      await new Promise((shown) => requestAnimationFrame(shown));
  };
  const { artifact } = await captureArtifact(frames, {
    // The pictures run at every frame, and look at more than has changed.
    attribution: { hotTime: false, wastedRecompute: false },
  });
  expect(app.clock.isRunning()).toBe(true);
  for (const scope of [/Thermometer/, /Tiles/, /Head/, /Source/, /LensRow/])
    expect(artifact).toStayWithinRerunBudget(0, { scope });
});

test("a dragged slider writes its own value: no other field, no scale and no list of marks or lines runs again", async () => {
  const app = await renderBench("#sim=junction&U=0.4");
  const { artifact } = await captureArtifact(
    () => now(() => app.change({ U: 0.41 })),
    { attribution: { hotTime: false, wastedRecompute: false } },
  );
  expect(artifact).toStayWithinRerunBudget(0, {
    scope: /^(createParameter\.scale|<For>)$/,
  });
  // The control, its track and its field
  expect(artifact).toStayWithinRerunBudget(3, {
    scope: "createParameter.written",
  });
});

test.each([
  ["junction", 390, "size layout"],
  ["bipolar", 834, "size layout"],
  // Three values may need two lines there.
  ["bipolar", 390, "none"],
] as const)(
  "%s, %i px wide: a new value lays out its badge's line and not the bench, where all surely fit",
  async (simulation, width, contain) => {
    await page.viewport(width, 844);
    await renderBench(`#sim=${simulation}`);
    const line = document.querySelector(".bench-badges > *")!;
    expect(getComputedStyle(line).contain).toBe(contain);
  },
);

test.fails(
  "a press on the next width opens its field, though the one that closes makes it move",
  async () => {
    await page.viewport(390, 844);
    await renderBench("#sim=bipolar");
    await userEvent.click(button(/^Weite des Emitters: /));
    await userEvent.keyboard("2");
    const next = button(/^Weite der Basis: /);
    const { width, height } = next.element().getBoundingClientRect();
    await userEvent.click(next, {
      position: { x: 0.75 * width, y: height / 2 },
    });
    await expect
      .poll(() =>
        page.getByRole("textbox", { name: "Weite der Basis" }).elements(),
      )
      .toHaveLength(1);
  },
);

test.fails(
  "a field beside the open measurement lies wholly on the screen and below no other control",
  async () => {
    await page.viewport(1024, 768);
    // What the measurement leaves of the window
    await renderBench("#sim=junction", "694px");
    for (const name of ["p-Gebiet", "n-Gebiet"]) {
      await userEvent.click(button(new RegExp(`^${name}: `)));
      const field = page.getByRole("textbox", { name }).element();
      const { left, right, top, bottom } = field.getBoundingClientRect();
      expect.soft(right, name).toBeLessThanOrEqual(694);
      const isSeen = [left + 2, (left + right) / 2, right - 2].map(
        (x) => document.elementFromPoint(x, (top + bottom) / 2) === field,
      );
      expect.soft(isSeen, name).toEqual([true, true, true]);
      await userEvent.keyboard("{Escape}");
    }
  },
);

test("a field with room beside it is as wide as ever", async () => {
  await renderBench();
  await userEvent.click(button(/^p-Gebiet: /));
  const field = page.getByRole("textbox", { name: "p-Gebiet" }).element();
  expect(field.getBoundingClientRect().width).toBe(112);
});
