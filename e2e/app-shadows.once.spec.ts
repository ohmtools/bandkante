import { expect, test, WITHOUT_MOTION } from "./app";
import { addShadowAt, reset, SHADOW_COLOURS, shadowList } from "./app-parts";

test.use(WITHOUT_MOTION);

test("six shadows at most, each in the first colour that is free", async ({
  app,
  page,
}) => {
  await app.open();
  for (const [voltage, shown] of [
    ["0,1", "100 mV"],
    ["0,2", "200 mV"],
    ["0,3", "300 mV"],
    ["0,4", "400 mV"],
    ["0,5", "500 mV"],
    ["0,6", "600 mV"],
  ])
    await addShadowAt(app, voltage, shown);
  const list = await shadowList(app);
  await expect(list.getByRole("listitem")).toHaveCount(6);
  await expect(
    list.getByRole("button", { name: /^Farbe ändern: / }),
  ).toHaveCount(6);
  for (const colour of SHADOW_COLOURS.slice(0, 6))
    await expect(
      list.getByRole("button", { name: `Farbe ändern: ${colour}` }),
    ).toBeVisible();
  await page.keyboard.press("Escape");

  await app.type("Spannung", "0,65");
  await expect(app.button("Schatten")).toBeDisabled();
  await app.button("Schatten").press("Enter");
  for (const place of [
    page.getByRole("tooltip"),
    page.getByRole("region", { name: "Meldungen" }),
  ])
    await expect(
      place.getByText("Höchstens 6 Schatten. Lösche zuerst einen alten."),
    ).toBeVisible();

  await shadowList(app);
  await app.press(
    list
      .getByRole("listitem")
      .filter({ hasText: "200 mV" })
      .getByRole("button", { name: "Schatten löschen" }),
  );
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await app.press(app.button("Schatten"));
  await shadowList(app);
  await expect(
    list
      .getByRole("listitem")
      .filter({ hasText: "wie jetzt" })
      .getByRole("button", { name: "Farbe ändern: Türkis" }),
  ).toBeVisible();

  await app.press(list.getByRole("button", { name: "Alle löschen" }));
  await expect(list.getByText(/^Noch kein Schatten/)).toBeVisible();
});

test("a shadow with other constants says so and brings them back, too", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
  await app.press(app.button("Schatten"));
  await page.evaluate(() => {
    location.hash = "#sim=junction&U=0.1";
  });
  await expect(app.button("Konstanten geändert")).toHaveCount(0);
  const list = await shadowList(app);
  await expect(list.getByText("andere Konstanten")).toBeVisible();
  await app.press(list.getByRole("button", { name: "Einstellungen anwenden" }));
  await expect(list.getByText("wie jetzt")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(app.button("Konstanten geändert")).toBeVisible();
});

test("a shadow says in what it differs, names for what is no number", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.25&metal=1&material=Ge&ND=1e16");
  await app.press(app.button("Schatten"));
  await reset(app);
  const list = await shadowList(app);
  for (const text of [/Ge/, /Metall/, /= 10¹⁶ cm⁻³/, /= 250 mV/])
    await expect(list.getByRole("listitem")).toHaveText(text);
});

test("each simulation has its own shadows", async ({ app, page }) => {
  await app.open();
  await app.press(app.button("Schatten"));
  await app.simulation("MOSFET");
  const list = await shadowList(app);
  await expect(list.getByText(/^Noch kein Schatten/)).toBeVisible();
  await page.keyboard.press("Escape");
  await app.simulation("pn-Übergang");
  await expect((await shadowList(app)).getByText("wie jetzt")).toBeVisible();
});

test("shadows that are deleted can be brought back, one and all", async ({
  app,
  page,
}) => {
  await app.open();
  await addShadowAt(app, "0,1", "100 mV");
  await addShadowAt(app, "0,2", "200 mV");
  const kept = expect.poll(() =>
    page.evaluate(() => {
      const all = JSON.parse(localStorage.getItem("bandkante:shadows")!);
      return Object.values(all).flat().length;
    }),
  );
  const undo = page
    .getByRole("region", { name: "Meldungen" })
    .getByRole("button", { name: "Rückgängig" });
  for (const [name, left] of [
    ["Schatten löschen", 1],
    ["Alle löschen", 0],
  ] as const) {
    const list = await shadowList(app);
    await app.press(list.getByRole("button", { name }).first());
    await kept.toBe(left);
    await undo.click({ timeout: 5000 });
    await kept.toBe(2);
    await page.reload();
  }
});
