import { changesFrom, expect, picture, test, WITHOUT_MOTION } from "./app";
import { addShadowAt, reset, SHADOW_COLOURS, shadowList } from "./app-parts";

test.use(WITHOUT_MOTION);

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

test("a shadow takes another colour, in the list and in the lens", async ({
  app,
  page,
}) => {
  await app.open();
  await addShadowAt(app, "0,3", "300 mV");
  await reset(app);
  await app.effect("Gleichgewicht");
  const grey = await picture(app.lens);
  const list = await shadowList(app);
  const change = list.getByRole("button", { name: /^Farbe ändern: / });
  await expect(change).toHaveAccessibleName("Farbe ändern: Grau");
  if ((await change.getAttribute("aria-expanded")) !== "true")
    await app.press(change);
  const colours = list.getByRole("group", { name: "Farbe ändern" });
  await expect(colours.getByRole("button")).toHaveCount(SHADOW_COLOURS.length);
  for (const [i, name] of SHADOW_COLOURS.entries())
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
