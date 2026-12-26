import {
  changesFrom,
  expect,
  picture,
  returnsTo,
  test,
  WITHOUT_MOTION,
} from "./app";
import {
  ACTIONS,
  goTo,
  leaveMeasurement,
  measurement,
  reset,
  shadowList,
  TABS,
  written,
} from "./app-parts";
import { boxOf } from "./bench";

test.use(WITHOUT_MOTION);

test("the header: one row with what opens, the tabs of the four simulations and one heading", async ({
  app,
  page,
}) => {
  await app.open();
  await expect(page).toHaveTitle("Bandkante");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText([
    "Bandkante",
  ]);
  const tabs = page
    .getByRole("tablist", { name: "Simulationen" })
    .getByRole("tab");
  await expect(tabs).toHaveText(
    Object.values(TABS).map((names) => names[app.phone ? 1 : 0]),
    { useInnerText: true },
  );
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  const banner = page.getByRole("banner");
  const boxes = [];
  for (const name of ACTIONS)
    boxes.push(await boxOf(banner.getByRole("button", { name, exact: true })));
  expect(boxes.map(({ x }) => x)).toEqual(
    boxes.map(({ x }) => x).toSorted((a, b) => a - b),
  );
  expect(new Set(boxes.map(({ y, height }) => y + height / 2)).size).toBe(1);
});

test("a preset sets the whole device, the reset takes it back", async ({
  app,
}) => {
  await app.open();
  const [device, lens] = [await picture(app.device), await picture(app.lens)];
  await app.pick("Voreinstellungen", /^Z-Diode/);
  await app.effect("Zener-Effekt");
  await expect(app.value("Spannung")).toHaveText("−5,00 V");
  await changesFrom(app.lens, lens);
  await reset(app);
  await app.effect("Gleichgewicht");
  await expect(app.value("Spannung")).toHaveText("0 V");
  await returnsTo(app.lens, lens);
  await returnsTo(app.device, device);
});

test("a reload keeps simulation, settings, lens, chart and shadows", async ({
  app,
  page,
}) => {
  await app.open();
  await goTo(app, "mosfet");
  await app.type("Gate", "1,5");
  await app.pickLens("Längs des Kanals");
  await measurement(app);
  await app.pick(/^Diagramm wählen: /, "Übertragungskennlinie");
  await leaveMeasurement(app);
  await app.press(app.button("Schatten"));
  await goTo(app, "junction");
  await app.type("Spannung", "0,3");
  await written(page, /^#sim=junction&.*&U=0\.3&/);

  await page.reload();
  await expect(app.value("Spannung")).toHaveText("300 mV");
  await goTo(app, "mosfet");
  await expect(app.value("Gate")).toHaveText("1,50 V");
  await expect(app.lens).toHaveAccessibleName("Linse: Längs des Kanals");
  await expect((await shadowList(app)).getByText("wie jetzt")).toBeVisible();
  await page.keyboard.press("Escape");
  await measurement(app);
  await expect(app.button(/^Diagramm wählen: /)).toHaveText(
    "Übertragungskennlinie",
  );
});
