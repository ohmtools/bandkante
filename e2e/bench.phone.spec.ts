import type { Page } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";
import {
  boxesOf,
  boxOf,
  middle,
  percent,
  surface,
  withoutOldNoise,
} from "./bench";

test.use(WITHOUT_MOTION);
test.beforeEach(withoutOldNoise);

type Finger = { id: number; x: number; y: number };

/** Real fingers, which only Chromium lets a test move */
async function fingers(page: Page) {
  const session = await page.context().newCDPSession(page);
  const send = (type: string, touchPoints: Finger[]) =>
    session.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints,
    });
  return {
    down: (all: Finger[]) => send("touchStart", all),
    move: (all: Finger[]) => send("touchMove", all),
    up: (left: Finger[] = []) => send("touchEnd", left),
  };
}

test("only the first finger on a slider moves it", async ({
  app,
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "no way to move two fingers");
  await app.open("#sim=junction");
  const slider = app.slider("Spannung");
  const { x, y, width } = await boxOf(slider);
  const at = (id: number, part: number) => ({
    id,
    x: x + 8 + part * (width - 16),
    y: y + 14,
  });
  const touch = await fingers(page);
  await touch.down([at(0, 0.3)]);
  await expect.poll(() => percent(slider)).toBeLessThan(33);
  await touch.down([at(0, 0.3), at(1, 0.9)]);
  await touch.move([at(0, 0.3), at(1, 0.8)]);
  expect(await percent(slider)).toBeLessThan(33);
  await touch.move([at(0, 0.6), at(1, 0.8)]);
  await expect.poll(() => percent(slider)).toBeGreaterThan(57);
  expect(await percent(slider)).toBeLessThan(63);
  await touch.up();
});

test("a finger drags a handle and the read head without scrolling anything", async ({
  app,
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "no way to move a finger");
  await app.open("#sim=junction");
  const touch = await fingers(page);
  const handle = app.slider("Weite des p-Gebiets ziehen");
  const before = await percent(handle);
  const { x, y } = middle(await boxOf(handle));
  await touch.down([{ id: 0, x, y }]);
  await touch.move([{ id: 0, x: x + 20, y: y - 30 }]);
  await touch.move([{ id: 0, x: x + 60, y: y - 60 }]);
  await touch.up();
  await expect.poll(() => percent(handle)).toBeLessThan(before - 15);
  const device = await boxOf(app.device);
  await touch.down([{ id: 0, x: device.x + 100, y: device.y + 60 }]);
  await touch.move([{ id: 0, x: device.x + 200, y: device.y + 20 }]);
  await touch.up();
  await expect
    .poll(async () => middle(await boxOf(app.button("Lesekopf entfernen"))).x)
    .toBeCloseTo(device.x + 200, -1);
  expect((await boxOf(app.device)).y).toBe(device.y);
});

test("a finger that starts at the edge of the screen on a handle does not leave the page", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  // The browsers take a swipe from the edge for "back", unless the touch is cancelled.
  const cancelled = (target: "handle" | "header", x: number) =>
    page.evaluate(
      ([target, x]) => {
        const all = [...document.querySelectorAll('[role="slider"]')];
        const element =
          target === "handle"
            ? all.find(
                (one) =>
                  one.getAttribute("aria-label") ===
                  "Weite des p-Gebiets ziehen",
              )!
            : document.querySelector("header")!;
        const touchstart = new Event("touchstart", {
          bubbles: true,
          cancelable: true,
        });
        // Desktop browsers have no way to make a Touch.
        const touches = [{ identifier: 1, clientX: x, clientY: 200 }];
        for (const all of ["touches", "targetTouches", "changedTouches"])
          Object.defineProperty(touchstart, all, { value: touches });
        return !element.dispatchEvent(touchstart);
      },
      [target, x] as const,
    );
  expect(await cancelled("handle", 20)).toBe(true);
  expect(await cancelled("handle", 380)).toBe(true);
  expect(await cancelled("handle", 100)).toBe(false);
  expect(await cancelled("header", 20)).toBe(false);
});

test("a tapped mark tells its name in the other half of the screen", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar");
  const mark = app.button(/^Grenze zur Sättigung/);
  await mark.tap();
  await expect(app.value("Kollektor–Emitter")).toHaveText("650 mV");
  const name = page.getByText(/^Grenze zur Sättigung/).last();
  await expect(name).toBeVisible();
  const { height } = page.viewportSize()!;
  expect(middle(await boxOf(mark)).y).toBeGreaterThan(height / 2);
  expect(middle(await boxOf(name)).y).toBeLessThan(height / 2);
});

test("the setup stands behind its button: thermometer, tiles, dopings, link and reset, in this order", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  await expect(app.slider("Temperatur")).toHaveCount(0);
  await app.setup(async () => {
    const setup = page.getByRole("dialog", { name: "Aufbau" });
    await expect(setup).toBeVisible();
    const boxes = await boxesOf(page, [
      app.slider("Temperatur"),
      app.button("Si Material, Material wählen"),
      app.slider("p-Gebiet"),
      app.slider("Licht"),
      app.slider("n-Gebiet"),
      app.button("Link kopieren"),
    ]);
    const tops = boxes.map(({ y }) => y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    await expect(app.slider("Temperatur")).toHaveAttribute(
      "aria-orientation",
      "horizontal",
    );
    const link = await boxOf(app.button("Link kopieren"));
    expect(Math.min(link.width, link.height)).toBeGreaterThanOrEqual(44);
  });
  await expect(app.button("Aufbau")).toBeFocused();
});

test("a popup of the setup closes alone, and the setup stays open", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  await app.press(app.button("Aufbau"));
  await app.press(app.button("Licht, Photonenenergie"));
  await expect(app.slider("Photonenenergie")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(app.slider("Photonenenergie")).toHaveCount(0);
  await expect(app.slider("Temperatur")).toBeVisible();
});

test("the gate stands with the sources on the phone, not in the setup", async ({
  app,
  page,
}) => {
  await app.open("#sim=mosfet");
  const gate = await boxOf(app.slider("Gate"));
  const [bulk, drain] = [
    await boxOf(app.slider("Substrat–Source")),
    await boxOf(app.slider("Drain–Source")),
  ];
  expect(gate.width).toBeGreaterThan(1.8 * bulk.width);
  expect(gate.y).toBeLessThan(bulk.y);
  expect(bulk.y).toBeCloseTo(drain.y, 0);
  expect(bulk.x + bulk.width).toBeLessThan(drain.x);
  await app.setup(async () => {
    const inSetup = page.getByRole("dialog").getByRole("slider");
    await expect(inSetup.and(app.slider("Substrat"))).toBeVisible();
    await expect(inSetup.and(app.slider("Gate"))).toHaveCount(0);
  });
});

test("the device takes a tap as the place of the read head, the MOSFET as that of the cut", async ({
  app,
  page,
}) => {
  await app.open("#sim=mosfet");
  const before = await page.evaluate(() => location.hash);
  await surface(page).tap({ position: { x: 120, y: 60 } });
  await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(before);
  await expect(app.button("Lesekopf entfernen")).toHaveCount(0);
});

test("the text of a value field is 16px, or iOS would zoom in", async ({
  app,
  page,
}) => {
  test.fail(!!process.env.OLD, "12px in the old one, against the design");
  await app.open();
  await app.press(app.value("Spannung"));
  await expect(
    page.getByRole("textbox", { name: "Spannung", exact: true }),
  ).toHaveCSS("font-size", "16px");
});
