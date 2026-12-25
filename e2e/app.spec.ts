import {
  ACTIONS,
  entriesOf,
  goTo,
  leaveMeasurement,
  measurement,
  PRESENT,
  reset,
  shadowList,
  TABS,
  written,
} from "./app-parts";
import {
  changesFrom,
  expect,
  picture,
  returnsTo,
  test,
  WITHOUT_MOTION,
} from "./app";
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

test("every simulation keeps its settings, its lens and its chart while another is shown", async ({
  app,
  page,
}) => {
  await app.open("#sim=crystal&T=400");
  await app.pickLens("Dichten");
  await measurement(app);
  await app.pick(/^Diagramm wählen: /, "Leitfähigkeit über T");
  await leaveMeasurement(app);

  await goTo(app, "bipolar");
  await app.effect("Aktiv-normal");
  await expect(app.lens).toHaveAccessibleName("Linse: Bänder");
  await app.type("Kollektor–Emitter", "2,5");

  await goTo(app, "crystal");
  await expect(app.lens).toHaveAccessibleName("Linse: Dichten");
  await app.setup(() => expect(app.value("Temperatur")).toHaveText("400 K"));
  await measurement(app);
  await expect(app.button(/^Diagramm wählen: /)).toHaveText(
    "Leitfähigkeit über T",
  );
  await leaveMeasurement(app);
  await goTo(app, "bipolar");
  await expect(app.value("Kollektor–Emitter")).toHaveText("2,50 V");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

for (const { hash, effect } of [
  { hash: "#sim=crystal", effect: "Störstellenerschöpfung" },
  { hash: "", effect: "Gleichgewicht" },
  { hash: "#sim=bipolar", effect: "Aktiv-normal" },
  { hash: "#sim=mosfet", effect: "Sättigung" },
])
  test(`${hash || "the first visit"} starts with ${effect}`, async ({
    app,
  }) => {
    await app.open(hash);
    await app.effect(effect);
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

test("the presets: each with a line on what it sets, the present one marked", async ({
  app,
}) => {
  await app.open();
  const marked = async () => {
    await app.press(app.button("Voreinstellungen"));
    await expect(app.entry(/./).first()).toBeVisible();
    const names = await app
      .entry(/./)
      .and(app.page.locator(PRESENT))
      .evaluateAll((entries) => entries.map((one) => one.textContent));
    await app.page.keyboard.press("Escape");
    await expect(app.entry(/./)).toHaveCount(0);
    return names;
  };
  expect(await entriesOf(app, app.button("Voreinstellungen"))).toEqual([
    "Ausgangszustand Si-Diode p⁺n, ohne Spannung",
    "Diode in Durchlass U = 0,45 V",
    "Z-Diode hoch dotiert, im Durchbruch bei −5 V",
    "Tunneldiode beide Seiten entartet, U = 0,1 V",
    "Schottky-Diode Metall auf n-Si, U = 0,25 V",
    "Solarzelle mit Licht, U = 0,4 V",
    "Leuchtdiode GaAs, U = 1,3 V",
  ]);
  expect(await marked()).toEqual([expect.stringMatching(/^Ausgangszustand/)]);
  // Set by hand it is the same one
  await app.type("Spannung", "0,45");
  expect(await marked()).toEqual([
    expect.stringMatching(/^Diode in Durchlass/),
  ]);
  await app.type("Spannung", "0,46");
  expect(await marked()).toEqual([]);
});

test("a preset leaves lens and chart as they are", async ({ app }) => {
  await app.open("#sim=mosfet");
  await app.pickLens("Längs des Kanals");
  await measurement(app);
  await app.pick(/^Diagramm wählen: /, "C(V)");
  await leaveMeasurement(app);
  await app.pick("Voreinstellungen", /^pFET/);
  await app.setup(() => expect(app.button("Typ: pFET")).toBeVisible());
  await expect(app.lens).toHaveAccessibleName("Linse: Längs des Kanals");
  await measurement(app);
  await expect(app.button(/^Diagramm wählen: /)).toHaveText("C(V)");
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
