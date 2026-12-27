import { expect, frames, test, WITHOUT_MOTION } from "./app";
import {
  entriesOf,
  expectLanguage,
  goTo,
  leaveMeasurement,
  measurement,
  PRESENT,
  shadowList,
  store,
} from "./app-parts";
import { boxOf } from "./bench";
import { outsideOfLandmarks } from "./look-checks";
import { PHONES } from "./look-views";

test.use(WITHOUT_MOTION);

const JUNCTION = {
  material: "Si",
  NA: 1e18,
  ND: 4.5e14,
  Wp: 0.03,
  Wn: 0.03,
  tau0: 1e-5,
  metal: false,
  T: 300,
  U: 0.4,
  light: 0,
  hnu: 1.5,
  lamp: 0.5,
};

test("what an earlier version has stored still counts", async ({
  app,
  page,
}) => {
  await store(page, {
    "bandkante:sim": '"junction"',
    "bandkante:lens": { junction: "field", mosfet: "along" },
    "bandkante:chart": { junction: "caps" },
    "bandkante:constants": { Wg_Si: 1.1 },
    "bandkante:panels": ["measure"],
    "bandkante:panel": "map",
    "bandkante:intro": true,
    "bandkante:shadows": {
      junction: [
        { id: "a", params: JUNCTION, constants: {}, color: "teal" },
        {
          id: "b",
          params: { ...JUNCTION, U: 0 },
          constants: { Wg_Si: 1.1 },
          color: "orange",
        },
      ],
    },
  });
  await app.open();
  await app.effect("Gleichgewicht");
  await expect(app.lens).toHaveAccessibleName("Linse: Feld und Ladung");
  await expect(app.button("Konstanten geändert")).toBeVisible();
  await expect(app.panel("Landkarte der Effekte")).toHaveCount(0);
  await expect(app.button("Diagramm wählen: Kapazitäten über U")).toBeVisible();
  const list = await shadowList(app);
  await expect(list.getByRole("listitem")).toHaveText([
    /400 mV.*andere Konstanten/s,
    /wie jetzt/,
  ]);
  await expect(
    list.getByRole("button", { name: "Farbe ändern: Türkis" }),
  ).toBeVisible();
  await expect(
    list.getByRole("button", { name: "Farbe ändern: Orange" }),
  ).toBeVisible();
});

for (const [what, junk] of [
  ["what is no JSON", '{"cut off'],
  ["null", "null"],
  ["a list", "[1]"],
  ["an object of something else", '{"junction":{"U":"x"},"mosfet":7}'],
])
  test(`starts as new where the storage holds ${what}`, async ({
    app,
    page,
  }) => {
    const keys = [
      ...["constants", "sim", "lens", "chart", "tempo", "shadows", "panels"],
      ...["intro", "width-measure", "width-map", "width-guide"],
    ];
    await store(page, {
      ...Object.fromEntries(keys.map((key) => [`bandkante:${key}`, junk])),
      "bandkante-locale": junk,
    });
    await page.addInitScript(
      (junk) => sessionStorage.setItem("bandkante:params", junk),
      junk,
    );
    await app.open();
    await expectLanguage(page, "de");
    await app.effect("Gleichgewicht");
    await expect(app.lens).toHaveAccessibleName("Linse: Bänder");
    await expect(app.button("Konstanten geändert")).toHaveCount(0);
    await expect(app.button("Diagramm wählen: Kennlinie")).toBeVisible();
    await expect((await shadowList(app)).getByText(/^Noch kein/)).toBeVisible();
  });

test("works where the browser stores nothing, a chosen language included", async ({
  app,
  page,
}) => {
  await page.addInitScript(() => {
    for (const storage of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, storage, {
        get() {
          throw new DOMException("", "SecurityError");
        },
      });
  });
  await app.open("#sim=junction&U=0.45");
  await app.effect("Ideale Diode");
  await app.press(app.button("Schatten"));
  await app.type("Spannung", "0");
  await expect((await shadowList(app)).getByText("450 mV")).toBeVisible();
  await page.keyboard.press("Escape");
  const general = await app.settings("Allgemein");
  await app.press(general.getByRole("tab", { name: "English" }));
  await expectLanguage(page, "en");
});

for (const [locale, language] of [
  ["en-US", "en"],
  ["de-AT", "de"],
  ["fr-FR", "en"],
] as const)
  test.describe(`on a device in ${locale}`, () => {
    test.use({ locale });
    test(`speaks ${language}`, async ({ app, page }) => {
      await page.goto("/");
      await expectLanguage(page, language);
      expect(app.phone).toBe(false);
    });
  });

test("takes the first of the device’s languages that it speaks", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "languages", {
      value: ["fr-FR", "de-CH", "en-GB"],
    }),
  );
  await page.goto("/");
  await expectLanguage(page, "de");
});

test("a chosen language of an earlier version stays", async ({ page }) => {
  await store(page, { "bandkante-locale": "en" });
  await page.goto("/");
  await expectLanguage(page, "en");
});

test.describe("without the part that sets the formulas", () => {
  test.use({ expectedErrors: /interactive-widget|ERR_FAILED|import|Load/i });

  test("a formula stands there as its source", async ({ app, page }) => {
    await page.route(/katex[^/]*\.js/i, (route) => route.abort());
    await app.open("#sim=junction&U=0.45");
    await app.press(app.computed("Barriere"));
    const formula = page.getByRole("dialog", { name: "Formel zu Barriere" });
    await expect(formula.getByText(/U_D/).first()).toBeVisible();
    await expect(formula.getByText("Ergebnis")).toBeVisible();
  });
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
    "Tunneldiode Germanium, beide Seiten entartet, U = 0,1 V",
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

test("everything lies in a landmark, so that a screen reader can jump to it", async ({
  page,
}) => {
  await page.setViewportSize(PHONES[0]);
  await page.goto("/");
  await expect(page.getByRole("img", { name: /^Effekt: / })).toBeVisible();
  expect(await outsideOfLandmarks(page)).toEqual([]);
});

for (const [paper, size] of Object.entries({
  upright: { width: 718, height: 1020 },
  across: { width: 1047, height: 690 },
}))
  test(`on a sheet of paper, ${paper}, stand the whole device, its lens and below them the open measurement`, async ({
    app,
    page,
  }) => {
    await app.open("#sim=junction");
    await expect(app.panel("Messung")).toBeVisible();
    await page.setViewportSize(size);
    const measurement = page.locator("[data-cover]");
    await expect(measurement).toBeVisible();
    await page.emulateMedia({ media: "print" });
    const source = await boxOf(app.slider("Spannung"));
    expect((await boxOf(measurement)).y).toBeGreaterThan(source.y);
    const whole = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }));
    expect(whole.width).toBe(size.width);
    for (const one of [
      app.device,
      app.lens,
      measurement.getByText("Größte Feldstärke"),
    ]) {
      const { x, y, width, height } = await boxOf(one);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(whole.width);
      expect(y + height).toBeLessThanOrEqual(whole.height);
    }
    // A sheet has no time to draw the pictures anew: they are scaled, and nothing lies on them.
    const [device, lens] = [await boxOf(app.device), await boxOf(app.lens)];
    expect(device.width).toBeGreaterThan(600);
    expect(lens.y).toBeGreaterThan(device.y + device.height + 32);
    const ratio = await app.device.evaluate((canvas) => {
      canvas.parentElement!.style.width = "50%";
      const { width, height } = canvas.getBoundingClientRect();
      const { width: across, height: down } = canvas as HTMLCanvasElement;
      return width / height / (across / down);
    });
    expect(ratio).toBeCloseTo(1, 1);
  });

test("on paper the device is light, also where the screen is dark", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await app.open("#sim=junction");
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  const light = await app.device.evaluate(
    async (_, bytes) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.from(atob(bytes), (one) => one.charCodeAt(0))]),
      );
      const context = new OffscreenCanvas(1, 1).getContext("2d")!;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data[1];
    },
    (await app.device.screenshot()).toString("base64"),
  );
  expect(light).toBeGreaterThan(128);
});

test("the measurement and the map beside each other are both open after printing, and on paper", async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 1680, height: 900 });
  await app.open("#sim=junction");
  await app.openPanel("Landkarte der Effekte");
  const panels = [app.panel("Messung"), app.panel("Landkarte der Effekte")];
  for (const panel of panels) await expect(panel).toBeVisible();
  await page.pdf({ format: "A4" });
  await frames(page, 2);
  for (const panel of panels) await expect(panel).toBeVisible();
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.emulateMedia({ media: "print" });
  for (const text of ["Größte Feldstärke", "Landkarte der Effekte"])
    await expect(
      page.locator("[data-cover]").getByText(text).first(),
    ).toBeVisible();
});

test("on paper the areas of the map fill the map, so that the point stands on its own one", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.45");
  const map = await app.openPanel("Landkarte der Effekte");
  const areas = map.getByRole("img", { name: /^Landkarte über/ });
  await expect(areas).toBeVisible();
  await page.emulateMedia({ media: "print" });
  // A sheet is wider than the panel and has no time to draw it anew.
  const [drawn, whole] = await areas.evaluate((canvas) => {
    const box = canvas.parentElement!.parentElement!;
    box.style.width = "200%";
    return [canvas, box].map((one) => one.getBoundingClientRect().width);
  });
  expect(drawn).toBeCloseTo(whole, 0);
});

for (const [sim, width] of [
  ["junction", 360],
  ["mosfet", 390],
] as const)
  test(`${sim}: printed on a phone of ${width}px, the open map is on the sheets, too`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 360 ? 740 : 844 });
    await app.open(`#sim=${sim}`);
    await app.button("Landkarte der Effekte").click();
    await expect(page.locator("canvas").last()).toBeVisible();
    const sheets = await page.pdf({
      format: "A4",
      outline: true,
      tagged: true,
    });
    const headings = sheets.toString("latin1").match(/\/Title \([^)]+\)/g);
    expect(headings).toContain("/Title (Landkarte der Effekte)");
  });

for (const [sim, width, height, last] of [
  ["crystal", 360, 740, "Eigenleitungsdichte"],
  ["mosfet", 390, 844, "Gatestromdichte"],
] as const)
  test(`${sim}: printed on a phone of ${width}px, the measurement is on the sheets to its last value`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await app.open(`#sim=${sim}`);
    await app.button("Messung").click();
    const term = page.getByRole("term").last();
    await expect(term).toHaveText(last);
    // What is a heading stands in the outline of the file, if it is on one of its sheets.
    await term.evaluate((one) => {
      one.role = "heading";
      one.ariaLevel = "3";
    });
    const sheets = await page.pdf({
      format: "A4",
      outline: true,
      tagged: true,
    });
    const headings = sheets.toString("latin1").match(/\/Title \([^)]+\)/g);
    expect(headings).toContain(`/Title (${last})`);
  });

test("no edge of a sheet runs through the slider of a source", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  await page.emulateMedia({ media: "print" });
  const mayBreak = await app.slider("Spannung").evaluate((slider) => {
    const around: string[] = [];
    for (let one = slider.parentElement; one; one = one.parentElement)
      around.push(getComputedStyle(one).breakInside);
    return !around.includes("avoid");
  });
  expect(mayBreak).toBe(false);
});

test("printed across, the thermometer and the tiles below it stay on the first sheet", async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 1123, height: 794 });
  await app.open("#sim=mosfet");
  await page.emulateMedia({ media: "print" });
  // From a phone the pictures are scaled up, and the bench is higher than a sheet.
  await app.device.evaluate((canvas) => {
    canvas.closest<HTMLElement>(".bench-device")!.style.height = "900px";
  });
  for (const one of [
    page.getByRole("slider", { name: "Temperatur" }),
    app.button("Typ: nFET"),
    app.button("Typ: nFET").locator("..").getByRole("button").last(),
  ]) {
    const { y, height } = await boxOf(one);
    expect(y + height).toBeLessThanOrEqual(794);
  }
});

test("printed from a wide window, the step of the open guide is on the sheets, too", async ({
  app,
  page,
}) => {
  await app.open("#sim=mosfet");
  await app.button("Anleitung").click();
  const title = page.getByRole("heading", { name: "Aufbau", exact: true });
  await expect(title).toBeVisible();
  const before = await title.elementHandle();
  const sheets = await page.pdf({ format: "A4", outline: true, tagged: true });
  const headings = sheets.toString("latin1").match(/\/Title \([^)]+\)/g);
  expect(headings).toContain("/Title (Aufbau)");
  // Afterwards it is as before, not made anew.
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await before!.evaluate((title) => title.isConnected)).toBe(true);
});
