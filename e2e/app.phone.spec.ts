import { expect, test, WITHOUT_MOTION } from "./app";
import { ACTIONS, goTo, guide, openConstants } from "./app-parts";
import { boxOf } from "./bench";

test.use(WITHOUT_MOTION);

test("the tabs stand at the bottom, the whole width, the header without a name", async ({
  app,
  page,
}) => {
  await app.open();
  const tabs = page.getByRole("tablist", { name: "Simulationen" });
  const { x, y, width, height } = await boxOf(tabs);
  expect(y).toBeGreaterThan(740);
  expect(y + height).toBeLessThanOrEqual(844);
  expect(x).toBeLessThan(20);
  expect(width).toBeGreaterThan(340);
  await expect(
    page
      .getByRole("banner")
      .getByText("Bandkante", { exact: true })
      .and(page.locator(":not(h1)"))
      .filter({ visible: true }),
  ).toHaveCount(0);
  for (const name of ACTIONS)
    expect((await boxOf(app.button(name))).width).toBeGreaterThanOrEqual(40);
});

for (const name of ["Messung", "Landkarte der Effekte", "Einstellungen"])
  test(`“${name}” is a page of its own, which back in the browser closes`, async ({
    app,
    page,
  }) => {
    await app.open();
    await app.openPanel(name);
    const box = await boxOf(app.panel(name));
    expect(box).toMatchObject({ x: 0, width: 390 });
    expect(box.height).toBeGreaterThan(780);
    await page.goBack();
    await expect(app.panel(name)).toHaveCount(0);
    await expect(app.device).toBeVisible();
    await app.effect("Gleichgewicht");
  });

test("a reload shows the page that was open, and behind it the device", async ({
  app,
  page,
}) => {
  await app.open();
  await app.openPanel("Messung");
  await page.reload();
  await expect(app.panel("Messung")).toBeVisible();
  await app.closePanel("Messung");
  await expect(app.panel("Messung")).toHaveCount(0);
  await app.effect("Gleichgewicht");
});

test("the guide is a card above the device, which stays in sight", async ({
  app,
  page,
}) => {
  await app.open();
  const steps = guide(app);
  await steps.open();
  await expect(app.button("Anleitung")).toHaveAttribute("aria-pressed", "true");
  for (const step of [2, 3, 4]) {
    await steps.goTo(step);
    const card = await boxOf(steps.title);
    const device = await boxOf(app.device);
    expect(card.y + card.height).toBeLessThanOrEqual(device.y);
    await expect(app.device).toBeInViewport({ ratio: 1 });
    await expect(steps.next).toBeInViewport({ ratio: 1 });
  }
  await app.press(app.button("Schließen"));
  await expect(steps.title).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the guide opens the measurement for its chart and is still there behind it", async ({
  app,
  page,
}) => {
  await app.open();
  const steps = guide(app);
  await steps.open();
  await steps.goTo(5);
  await app.press(steps.chart);
  await expect(
    app.panel("Messung").getByRole("img", { name: /^Kennlinie\. / }),
  ).toBeVisible();
  await page.goBack();
  await expect(app.panel("Messung")).toHaveCount(0);
  await expect(steps.title).toHaveText(/^Ideale Diode/);
  await expect(steps.title).toBeInViewport({ ratio: 1 });
});

test("the settings go back page by page, by the button and in the browser", async ({
  app,
  page,
}) => {
  await app.open();
  await app.settings("Über");
  await page.goBack();
  await expect(app.panel("Einstellungen")).toBeVisible();
  await expect(app.panel("Über")).toHaveCount(0);
  await expect(
    app.panel("Einstellungen").getByRole("button", {
      name: /^(Allgemein|Konstanten|Über)/,
    }),
  ).toHaveText([/^Allgemein\s*Deutsch$/, /^Konstanten$/, /^Über\s*v\d/]);
  await page.goBack();
  await expect(app.panel("Einstellungen")).toHaveCount(0);
});

test("a constant in a formula of the measurement leads to the settings, and back to the measurement", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.45&c.Wg_Si=1.1");
  await expect(app.button("Konstanten geändert")).toBeVisible();
  await app.openPanel("Messung");
  await app.press(app.computed("Größte Feldstärke"));
  const formula = page.getByRole("dialog", {
    name: "Formel zu Größte Feldstärke",
  });
  await app.press(
    formula.getByRole("button", { name: /Elementarladung/ }).first(),
  );
  await expect(formula).toHaveCount(0);
  await expect(
    openConstants(app).getByRole("group", {
      name: "Elementarladung",
      exact: true,
    }),
  ).toBeInViewport({ ratio: 1 });
  await app.press(
    openConstants(app).getByRole("button", { name: "Zurück", exact: true }),
  );
  await expect(openConstants(app)).toHaveCount(0);
  await expect(app.panel("Messung")).toBeVisible();
});

test("menus and formulas come up from the bottom, as wide as the screen", async ({
  app,
  page,
}) => {
  await app.open();
  await app.press(app.button("Voreinstellungen"));
  const menu = page.getByRole("dialog").or(page.getByRole("menu")).last();
  await expect(menu).toBeVisible();
  const { x, y, width, height } = await boxOf(menu);
  expect({ x, width }).toEqual({ x: 0, width: 390 });
  expect(Math.round(y + height)).toBeGreaterThanOrEqual(844);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await goTo(app, "mosfet");
  await app.press(app.computed("Drainstrom je µm Weite"));
  const formula = page.getByRole("dialog", {
    name: "Formel zu Drainstrom je µm Weite",
  });
  await expect(formula).toBeVisible();
  expect(await boxOf(formula)).toMatchObject({ x: 0, width: 390 });
});

test("the guide of the bipolar transistor sends nobody to wires that a phone does not show", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar");
  await app.press(app.button("Anleitung"));
  await expect(
    page.getByRole("heading", { name: "Aufbau und Zählpfeile" }),
  ).toBeVisible();
  await expect(page.locator(".wires")).toBeHidden();
  await expect(page.getByText(/auf den Drähten/)).toHaveCount(0);
});

test("a finger on the arrow of the diffusion length shows its value, a finger on that its formula", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar");
  await expect(app.device).toBeVisible();
  const value = page.getByRole("button", { name: /^Ln = / });
  const arrow = await boxOf(value.locator(".."));
  await page.touchscreen.tap(arrow.x + 50, arrow.y + 14);
  await expect(value).toHaveCSS("opacity", "1");
  const { x, y } = await boxOf(value);
  await page.touchscreen.tap(x + 20, y + 8);
  await expect(page.getByRole("dialog")).toBeVisible();
});
