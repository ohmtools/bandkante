import { expect, picture, test, WITHOUT_MOTION } from "./app";
import {
  apart,
  boxOf,
  drag,
  middle,
  openAnew,
  percent,
  surface,
} from "./bench";

test.use(WITHOUT_MOTION);

test("a handle goes with the mouse: outwards makes the region wider, on the left, too", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar");
  const { width } = await boxOf(app.device);
  // 0.6 of the device is the whole way of the slider.
  const tenth = width * 0.06;
  for (const [name, outwards] of [
    ["Weite des Emitters ziehen", -1],
    ["Weite der Basis ziehen", 1],
    ["Weite des Kollektors ziehen", 1],
  ] as const) {
    const handle = app.slider(name);
    const before = await percent(handle);
    await drag(page, handle, outwards * tenth);
    await expect
      .poll(async () => Math.abs((await percent(handle)) - before - 10))
      .toBeLessThanOrEqual(1);
    await drag(page, handle, -outwards * tenth);
    await expect
      .poll(async () => Math.abs((await percent(handle)) - before))
      .toBeLessThanOrEqual(1);
  }
});

test("only the primary button of the mouse sets a slider, a handle or the read head", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  const lens = await picture(app.lens);
  const slider = app.slider("Spannung");
  const { x, y, width } = await boxOf(slider);
  await page.mouse.move(x + width * 0.2, y + 14);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(x + width * 0.3, y + 14);
  await page.mouse.up({ button: "right" });
  await expect(app.value("Spannung")).toHaveText("0 V");
  const handle = middle(await boxOf(app.slider("Weite des n-Gebiets ziehen")));
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(handle.x - 80, handle.y);
  await page.mouse.up({ button: "right" });
  await expect(app.value("Weite des n-Gebiets")).toHaveText("300 µm");
  await surface(page).click({ button: "right", position: { x: 200, y: 150 } });
  await page.mouse.move(0, 0);
  await expect(app.button("Lesekopf entfernen")).toHaveCount(0);
  await expect.poll(() => picture(app.lens)).toBe(lens);
});

test("a mark says its name under the mouse and lets the click through to itself", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar");
  const mark = app.button(/^Grenze zur Sättigung/);
  await mark.hover();
  await expect(page.getByText(/Regler dorthin setzen$/)).toBeVisible();
  await mark.click();
  await expect(app.value("Kollektor–Emitter")).toHaveText("650 mV");
});

test("the read head goes with the arrow keys, starts in the middle, and gives its focus back to the device", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  const group = surface(page);
  await group.focus();
  await group.press("ArrowRight");
  const remove = app.button("Lesekopf entfernen");
  const device = await boxOf(app.device);
  const place = async () =>
    (middle(await boxOf(remove)).x - device.x) / device.width;
  expect(await place()).toBeCloseTo(0.51, 2);
  await group.press("ArrowLeft");
  await group.press("ArrowLeft");
  expect(await place()).toBeCloseTo(0.49, 2);
  await group.press("Alt+ArrowRight");
  expect(await place()).toBeCloseTo(0.49, 2);
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(group).toBeFocused();
});

test("shift and the arrow keys move the lamp, which the device's name says only with light", async ({
  app,
  page,
}) => {
  await app.open("#sim=crystal");
  await expect(
    page.getByRole("img", { name: "Lampe seitlich ziehen" }),
  ).toHaveCount(0);
  await expect(surface(page)).not.toHaveAccessibleName(/Lampe/);
  await app.type("Licht", "50");
  const lamp = page.getByRole("img", { name: "Lampe seitlich ziehen" });
  await expect(surface(page)).toHaveAccessibleName(
    /Umschalt und Pfeiltasten verschieben die Lampe\.$/,
  );
  const before = (await boxOf(lamp)).x;
  const { width } = await boxOf(app.device);
  await surface(page).press("Shift+ArrowRight");
  await expect
    .poll(async () => (await boxOf(lamp)).x - before)
    .toBeCloseTo(width / 100, 0);
  // Pulled at its place at the upper edge it goes along with the mouse, and no read head comes.
  const at = middle(await boxOf(lamp));
  await page.mouse.move(at.x, at.y + 6);
  await page.mouse.down();
  await page.mouse.move(at.x - 100, at.y + 60, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => middle(await boxOf(lamp)).x)
    .toBeCloseTo(at.x - 100, 0);
  await expect(app.button("Lesekopf entfernen")).toHaveCount(0);
});

test("space pauses from sliders and handles, but presses a button that has the focus", async ({
  app,
}) => {
  await app.open("#sim=bipolar");
  await app.slider("Weite der Basis ziehen").press(" ");
  await expect(app.button("Weiter")).toBeVisible();
  await app.button("Typ: npn").press(" ");
  await expect(app.button("Typ: pnp")).toBeVisible();
  await expect(app.button("Weiter")).toBeVisible();
  await app.slider("Emitter").press(" ");
  await expect(app.button("Pause")).toBeVisible();
});

test("space and comma typed into a field stay there", async ({ app, page }) => {
  await app.open("#sim=junction");
  await app.value("Spannung").click();
  await page.keyboard.type("0,3 ");
  await expect(app.button("Pause")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(app.value("Spannung")).toHaveText("300 mV");
});

test("a keyboard steps with the buttons, once for each press", async ({
  app,
}) => {
  await app.open("#sim=junction");
  for (const name of ["Schritt zurück", "Schritt vor"]) {
    await app.button(name).press("Enter");
    await expect(app.button(name)).toBeFocused();
  }
});

test("everything on the bench can be reached with Tab, from the setup to the sources", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar");
  await app.value("Temperatur").focus();
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    seen.push(
      await page.evaluate(
        () =>
          document.activeElement?.getAttribute("aria-label") ??
          document.activeElement?.textContent ??
          "",
      ),
    );
    await page.keyboard.press("Tab");
  }
  const at = (name: string) => seen.findIndex((one) => one.startsWith(name));
  const order = [
    "Temperatur",
    "Typ: npn",
    "Link kopieren",
    "Emitter",
    "Tippen oder Ziehen",
    "Weite des Emitters",
    "Bänder",
    "Schatten",
    "Emitterstromdichte",
    "Basis–Emitter",
    "Kollektor–Emitter",
  ].map(at);
  expect(order).not.toContain(-1);
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

test("a width's value stands below its region, and no two lie on each other", async ({
  app,
}) => {
  const names = [
    "Weite des Emitters",
    "Weite der Basis",
    "Weite des Kollektors",
  ];
  // The shortest base, where all three crowd together, and the longest
  for (const WB of ["5e-6", "1e-4", "2e-3"]) {
    await openAnew(app, `#sim=bipolar&WB=${WB}`);
    const boxes = await Promise.all(
      names.map(async (name) => boxOf(app.value(name))),
    );
    expect(apart(boxes[0], boxes[1])).toBe(true);
    expect(apart(boxes[1], boxes[2])).toBe(true);
    const device = await boxOf(app.device);
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(device.x);
      expect(box.x + box.width).toBeLessThanOrEqual(device.x + device.width);
    }
  }
});

test("keys with Alt, Ctrl or ⌘ do not move a slider or a handle", async ({
  app,
}) => {
  await app.open("#sim=bipolar");
  for (const [slider, value] of [
    [app.slider("Kollektor–Emitter"), app.value("Kollektor–Emitter")],
    [app.slider("Weite der Basis ziehen"), app.value("Weite der Basis")],
  ]) {
    const before = await value.innerText();
    for (const key of ["Control+ArrowUp", "Alt+PageUp", "Meta+ArrowUp"])
      await slider.press(key);
    await expect(value).toHaveText(before);
    await slider.press("ArrowDown");
    await expect(value).not.toHaveText(before);
  }
});
