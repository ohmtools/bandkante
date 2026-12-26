import { expect, test, WITHOUT_MOTION } from "./app";
import { constants, expectLanguage } from "./app-parts";

test.use(WITHOUT_MOTION);

test("a language chosen in one tab changes the others", async ({
  app,
  page,
  context,
}) => {
  await app.open();
  const other = await context.newPage();
  await other.goto("/");
  await other
    .getByRole("button", { name: "Einstellungen", exact: true })
    .click();
  await other.getByRole("tab", { name: "English" }).click();
  await expectLanguage(other, "en");
  await expectLanguage(page, "en");
});

test("constants and shadows of one tab are there in the others", async ({
  app,
  context,
}) => {
  await app.open();
  const other = await context.newPage();
  await other.goto("/");
  await expect(
    other.getByRole("button", { name: "Schatten", exact: true }),
  ).toBeEnabled();

  await app.press(app.button("Schatten"));
  await other
    .getByRole("button", { name: "Schatten verwalten", exact: true })
    .click();
  await expect(other.getByText("wie jetzt")).toBeVisible();

  const open = await constants(app, "Material");
  await open
    .getByRole("textbox", { name: "Bandlücke", exact: true })
    .fill("1,1");
  await expect(
    other.getByRole("button", { name: "Konstanten geändert" }),
  ).toBeVisible();
  await expect(other.getByText("andere Konstanten")).toBeVisible();
});

test("light or dark follows the device, also while the app is open", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await app.open();
  const ground = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await ground();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(ground).not.toBe(light);
});
