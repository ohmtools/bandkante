import { changesFrom, expect, picture, test, WITHOUT_MOTION } from "./app";
import { guide, openConstants, store } from "./app-parts";
import { boxOf, drag } from "./bench";

const PANELS = ["Messung", "Landkarte der Effekte", "Anleitung"] as const;

test.describe("without motion", () => {
  test.use(WITHOUT_MOTION);

  test("below 1600 px one sidebar at a time, its button pressed; the same button closes it", async ({
    app,
  }) => {
    await app.open();
    const open = async (names: readonly string[]) => {
      for (const name of PANELS) {
        await expect(app.panel(name)).toHaveCount(names.includes(name) ? 1 : 0);
        await expect(app.button(name)).toHaveAttribute(
          "aria-pressed",
          String(names.includes(name)),
        );
      }
    };
    // On the first visit there is something to see beside the device
    await open(["Messung"]);
    await app.press(app.button("Landkarte der Effekte"));
    await open(["Landkarte der Effekte"]);
    await app.press(app.button("Anleitung"));
    await open(["Anleitung"]);
    await app.press(app.button("Anleitung"));
    await open([]);
    await app.page.reload();
    await expect(app.lens).toBeVisible();
    await open([]);
  });

  test("from 1600 px on two sidebars, the newer one on the right; the third takes the place of the oldest", async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width: 1700, height: 950 });
    await app.open();
    const left = async (name: string) => (await boxOf(app.panel(name))).x;
    await app.press(app.button("Landkarte der Effekte"));
    await expect(app.panel("Messung")).toBeVisible();
    expect(await left("Messung")).toBeLessThan(
      await left("Landkarte der Effekte"),
    );
    await app.press(app.button("Anleitung"));
    await expect(app.panel("Messung")).toHaveCount(0);
    expect(await left("Landkarte der Effekte")).toBeLessThan(
      await left("Anleitung"),
    );
    // In a narrower window the newer one stays
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(app.panel("Landkarte der Effekte")).toHaveCount(0);
    await expect(app.panel("Anleitung")).toBeVisible();
  });

  for (const { name, start, min, max } of [
    { name: "Messung", start: 330, min: 280, max: 560 },
    { name: "Landkarte der Effekte", start: 360, min: 300, max: 560 },
    { name: "Anleitung", start: 340, min: 280, max: 480 },
  ])
    test(`the width of “${name}”: ${start} px, by pointer and keys between ${min} and ${max}, kept`, async ({
      app,
      page,
    }) => {
      await app.open();
      if (name !== "Messung") await app.openPanel(name);
      const width = async () =>
        Math.round((await boxOf(app.panel(name))).width);
      const edge = app.panel(name).getByRole("separator", { name: /^Breite/ });
      expect(Math.abs((await width()) - start)).toBeLessThanOrEqual(1);
      await drag(page, edge, -60);
      await expect
        .poll(async () => Math.abs((await width()) - start - 60))
        .toBeLessThanOrEqual(2);
      const wider = await width();
      await edge.press("ArrowRight");
      await expect.poll(width).toBeLessThan(wider);
      await drag(page, edge, 600);
      await expect
        .poll(async () => Math.abs((await width()) - min))
        .toBeLessThanOrEqual(1);
      await drag(page, edge, -700);
      await expect
        .poll(async () => Math.abs((await width()) - max))
        .toBeLessThanOrEqual(1);
      await page.reload();
      await expect(app.panel(name)).toBeVisible();
      expect(Math.abs((await width()) - max)).toBeLessThanOrEqual(1);
    });

  test("a button without a text says its name under the pointer", async ({
    app,
    page,
  }) => {
    await app.open();
    for (const name of ["Voreinstellungen", "Einstellungen"]) {
      await app.button(name).hover();
      await expect(
        page.getByText(name, { exact: true }).filter({ visible: true }).last(),
      ).toBeVisible();
    }
  });

  test("the hint on changed constants has its text where there is room", async ({
    app,
    page,
  }) => {
    await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
    const hint = app.button("Konstanten geändert");
    await expect(hint).toBeVisible();
    expect((await boxOf(hint)).width).toBeGreaterThan(120);
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect
      .poll(async () => (await boxOf(hint)).width)
      .toBeLessThanOrEqual(40);
    await expect(app.button("Konstanten geändert")).toBeVisible();
  });

  test("Alt and an arrow go through the guide, but not while something is typed", async ({
    app,
    page,
  }) => {
    await app.open();
    const steps = guide(app);
    await steps.open();
    await page.keyboard.press("Alt+ArrowRight");
    await expect(steps.count).toHaveText("Schritt 2 von 17");
    await page.keyboard.press("Alt+ArrowRight");
    await expect(steps.count).toHaveText("Schritt 3 von 17");
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(steps.count).toHaveText("Schritt 2 von 17");
    await app.press(app.value("Spannung"));
    await page.keyboard.press("Alt+ArrowRight");
    await expect(steps.count).toHaveText("Schritt 2 von 17");
    await page.keyboard.press("Escape");
    // Closed it leaves the keys to the browser
    await app.press(app.button("Anleitung"));
    await expect(steps.title).toHaveCount(0);
  });

  test("Alt and an arrow leave the guide and the device alone behind the open settings", async ({
    app,
    page,
  }) => {
    await app.open();
    const steps = guide(app);
    await steps.open();
    await expect(steps.count).toHaveText("Schritt 1 von 17");
    await app.press(app.button("Einstellungen"));
    const settings = page.getByRole("dialog", { name: "Einstellungen" });
    await expect(settings).toBeVisible();
    const before = await page.evaluate(() => location.hash);
    await page.keyboard.press("Alt+ArrowRight");
    await page.keyboard.press("Alt+ArrowRight");
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await expect(steps.count).toHaveText("Schritt 1 von 17");
    expect(await page.evaluate(() => location.hash)).toBe(before);
  });

  test("the guide opens the measurement for its chart, gives it the focus and is back when it closes", async ({
    app,
  }) => {
    await app.open();
    const steps = guide(app);
    await steps.open();
    await expect(steps.chart).toHaveCount(0);
    await steps.goTo(5);
    await app.press(steps.chart);
    await expect(
      app.panel("Messung").getByRole("img", { name: /^Kennlinie\. / }),
    ).toBeVisible();
    await expect(steps.title).toHaveCount(0);
    await expect(app.button("Messung")).toBeFocused();
    await app.closePanel("Messung");
    await expect(steps.count).toHaveText("Schritt 5 von 17");
  });

  test("beside the measurement the guide has no button for the chart", async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width: 1700, height: 950 });
    await app.open("#sim=junction");
    const steps = guide(app);
    await steps.open();
    await steps.goTo(5);
    await expect(app.panel("Messung")).toBeVisible();
    await expect(steps.chart).toHaveCount(0);
    await app.closePanel("Messung");
    await expect(steps.chart).toBeVisible();
  });

  test("the settings: a dialog with its sections on the left, closed by Escape and its button", async ({
    app,
    page,
  }) => {
    await app.open();
    const settings = page.getByRole("dialog", { name: "Einstellungen" });
    await app.press(app.button("Einstellungen"));
    await expect(
      settings.getByRole("navigation").getByRole("button"),
    ).toHaveText(["Allgemein", "Konstanten", "Über"], { useInnerText: true });
    await expect(
      settings.getByRole("heading", { name: "Allgemein", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await expect(app.button("Einstellungen")).toBeFocused();
    await app.press(app.button("Einstellungen"));
    await app.press(
      settings.getByRole("button", { name: "Schließen", exact: true }),
    );
    await expect(settings).toHaveCount(0);
  });

  test("a constant goes from its field to the next by Tab and by its letter to its row", async ({
    app,
    page,
  }) => {
    await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
    await app.press(app.button("Konstanten geändert"));
    const row = openConstants(app).getByRole("group", {
      name: "Bandlücke",
      exact: true,
    });
    await expect(row).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(row.getByRole("textbox")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      row.getByRole("button", { name: /^Zurück zum Standard/ }),
    ).toBeFocused();
  });
});

test("the sliders glide to a step of the guide, all together, until a hand changes something", async ({
  app,
  page,
}) => {
  await store(page, { "bandkante:intro": true });
  await page.clock.install();
  await app.open();
  const steps = guide(app);
  await steps.open();
  await steps.goTo(2);
  await page.clock.runFor(5000);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const width = app.value("Weite des n-Gebiets");
  const shown = async () =>
    parseFloat((await width.innerText()).replace(",", "."));
  await expect(width).toHaveText("300 µm");
  await app.press(steps.next);
  await page.clock.runFor(350);
  // Half of the time is half of the way on the slider, whose scale is logarithmic
  const half = await shown();
  expect(half).toBeGreaterThan(25);
  expect(half).toBeLessThan(60);
  await expect(app.value("Spannung")).not.toHaveText(/^(0 V|300 mV)$/);

  await app.slider("Temperatur").press("ArrowUp");
  await page.clock.runFor(2000);
  expect(Math.abs((await shown()) - half)).toBeLessThan(5);
  await app.press(steps.apply);
  await page.clock.runFor(1000);
  await expect(width).toHaveText("5,00 µm");
});

test("the first step of the guide shows the thought experiment again", async ({
  app,
  page,
}) => {
  await store(page, { "bandkante:intro": true });
  await app.open();
  await app.press(app.button("Pause"));
  const steps = guide(app);
  await steps.open();
  const before = await picture(app.device);
  await app.press(steps.apply);
  await changesFrom(app.device, before);
});
