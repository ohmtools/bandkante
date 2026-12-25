import {
  changesFrom,
  expect,
  picture,
  test,
  WITHOUT_MOTION,
  type App,
} from "./app";
import { reset, shadowList } from "./app-parts";

test.use(WITHOUT_MOTION);

const COLOURS = [
  "Grau",
  "Türkis",
  "Grün",
  "Bernstein",
  "Violett",
  "Blau",
  "Orange",
];

const addAt = async (app: App, voltage: string, shown: string) => {
  await app.type("Spannung", voltage);
  await expect(app.value("Spannung")).toHaveText(shown);
  await app.press(app.button("Schatten"));
};

test("a shadow keeps the settings in the picture and gives them back", async ({
  app,
  page,
}) => {
  await app.open();
  await app.type("Spannung", "0,45");
  await app.effect("Ideale Diode");
  await app.press(app.button("Schatten"));
  await reset(app);
  await app.effect("Gleichgewicht");
  const withShadow = await picture(app.lens);

  const list = await shadowList(app);
  await expect(list.getByText("450 mV")).toBeVisible();
  await expect(list.getByText("Schatten 1", { exact: true })).toBeVisible();
  await app.press(list.getByRole("button", { name: "Einstellungen anwenden" }));
  await expect(list.getByText("wie jetzt")).toBeVisible();
  await expect(
    list.getByRole("button", { name: "Einstellungen anwenden" }),
  ).toBeDisabled();
  await app.press(list.getByRole("button", { name: "Schatten löschen" }));
  await expect(
    list.getByText(/^Noch kein Schatten\. Ein Tippen/),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await app.effect("Ideale Diode");
  await reset(app);
  await app.effect("Gleichgewicht");
  await changesFrom(app.lens, withShadow);
});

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
    await addAt(app, voltage, shown);
  const list = await shadowList(app);
  await expect(list.getByRole("listitem")).toHaveCount(6);
  await expect(
    list.getByRole("button", { name: /^Farbe ändern: / }),
  ).toHaveCount(6);
  for (const colour of COLOURS.slice(0, 6))
    await expect(
      list.getByRole("button", { name: `Farbe ändern: ${colour}` }),
    ).toBeVisible();
  await page.keyboard.press("Escape");

  await app.type("Spannung", "0,65");
  await expect(app.button("Schatten")).toBeDisabled();
  await app.button("Schatten").press("Enter");
  await expect(
    page.getByText("Höchstens 6 Schatten. Lösche zuerst einen alten."),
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

test("a shadow takes another colour, in the list and in the lens", async ({
  app,
  page,
}) => {
  await app.open();
  await addAt(app, "0,3", "300 mV");
  await reset(app);
  await app.effect("Gleichgewicht");
  const grey = await picture(app.lens);
  const list = await shadowList(app);
  const change = list.getByRole("button", { name: /^Farbe ändern: / });
  await expect(change).toHaveAccessibleName("Farbe ändern: Grau");
  if ((await change.getAttribute("aria-expanded")) !== "true")
    await app.press(change);
  const colours = list.getByRole("group", { name: "Farbe ändern" });
  await expect(colours.getByRole("button")).toHaveCount(COLOURS.length);
  for (const [i, name] of COLOURS.entries())
    await expect(colours.getByRole("button").nth(i)).toHaveAccessibleName(name);
  await expect(colours.getByRole("button", { name: "Grau" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await app.press(colours.getByRole("button", { name: "Orange" }));
  await expect(change).toHaveAccessibleName("Farbe ändern: Orange");
  await page.keyboard.press("Escape");
  await changesFrom(app.lens, grey);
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
  await app.simulation(app.phone ? "pn" : "pn-Übergang");
  await expect((await shadowList(app)).getByText("wie jetzt")).toBeVisible();
});
