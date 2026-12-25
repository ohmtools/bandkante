import {
  changesFrom,
  drawn,
  expect,
  picture,
  test,
  WITHOUT_MOTION,
} from "./app";
import {
  constants,
  entriesOf,
  goTo,
  guide,
  leaveMeasurement,
  measurement,
  PRESENT,
  written,
} from "./app-parts";
import { boxOf } from "./bench";

test.use(WITHOUT_MOTION);

const chartButton = /^Diagramm wählen: /;

test("the measurement follows the device, switches its chart and closes", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.45");
  const panel = await measurement(app);
  await expect(
    panel.getByRole("img", { name: /^Kennlinie\. U = 450 mV/ }),
  ).toBeVisible();
  await expect(panel.getByText("Ideale Diode")).toBeVisible();
  await app.pick(chartButton, "Kapazitäten über U");
  const chart = panel.getByRole("img", { name: /^Kapazitäten über U\. / });
  await expect(chart).toBeVisible();
  const before = (await chart.getAttribute("aria-label"))!;

  await app.closePanel("Messung");
  await app.type("Spannung", "-3");
  await app.openPanel("Messung");
  await expect(chart).not.toHaveAccessibleName(before);
});

for (const { simulation, charts, scale } of [
  {
    simulation: "crystal",
    charts: [
      "Dichte über T",
      "Leitfähigkeit über T",
      "Driftgeschwindigkeit über Feld",
      "Beweglichkeit über Dotierung",
      "Bandlücken im Vergleich",
    ],
  },
  {
    simulation: "junction",
    charts: [
      "Kennlinie",
      "Kapazitäten über U",
      "1/Cs² über U",
      "CD und gd über f",
    ],
    scale: "log",
  },
  {
    simulation: "bipolar",
    charts: [
      "Ausgangskennlinien",
      "Übertragungskennlinie",
      "B über IC",
      "β über f",
    ],
    scale: "linear",
  },
  {
    simulation: "mosfet",
    charts: [
      "Ausgangskennlinien",
      "Übertragungskennlinie",
      "C(V)",
      "Gate-Kapazität über UDS",
    ],
    scale: "linear",
  },
] as const)
  test(`the charts of the ${simulation}, the first one at the start${scale ? `, its scale ${scale}` : ""}`, async ({
    app,
  }) => {
    await app.open(`#sim=${simulation}`);
    const panel = await measurement(app);
    await expect(app.button(chartButton)).toHaveText(charts[0]);
    const scales = panel.getByRole("tablist", { name: "Skala" });
    if (scale)
      await expect(
        scales.getByRole("tab", { name: scale, exact: true }),
      ).toHaveAttribute("aria-selected", "true");
    else await expect(scales).toHaveCount(0);
    expect(await entriesOf(app, app.button(chartButton))).toEqual([...charts]);
    await app.press(app.button(chartButton));
    await expect(app.entry(/./).and(app.page.locator(PRESENT))).toHaveText(
      charts[0],
    );
  });

test("each chart keeps its own scale, and one without a choice shows none", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.45");
  const panel = await measurement(app);
  const scale = (name: string) => panel.getByRole("tab", { name, exact: true });
  const chart = panel.getByRole("img", { name: /^Kennlinie/ });
  const logarithmic = await chart.innerHTML();
  await app.press(scale("linear"));
  await expect.poll(() => chart.innerHTML()).not.toBe(logarithmic);
  await app.pick(chartButton, "1/Cs² über U");
  await expect(scale("log")).toHaveCount(0);
  await app.pick(chartButton, "Kennlinie");
  await expect(scale("linear")).toHaveAttribute("aria-selected", "true");
  await leaveMeasurement(app);
  await goTo(app, "bipolar");
  await goTo(app, "junction");
  await measurement(app);
  await expect(scale("linear")).toHaveAttribute("aria-selected", "true");
});

test("the card of the effect: name, number in the guide, text, page, then two hints", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.45");
  const panel = await measurement(app);
  const card = panel.locator("[aria-live=polite]");
  await expect(card).toHaveText(
    /^Ideale Diode\s*K3\.3\s*Diffusion der injizierten Minoritäten: die ideale Steigung 1\/UT in der log-Darstellung\.\s*S\. 138–139\s*Diffusionskapazität\s*K3\.9\s*In Durchlass dominiert CD .*Wärme statt Licht\s*K3\.13\s*Im indirekten Halbleiter/s,
  );
  // The specific hint comes before the general one, and there are two at most
  await expect(card.getByText(/^K3\.\d+$/)).toHaveText([
    "K3.3",
    "K3.9",
    "K3.13",
  ]);
});

test("a case that is no step of the guide has neither number nor page", async ({
  app,
}) => {
  await app.open();
  const card = (await measurement(app)).locator("[aria-live=polite]");
  await expect(card.getByText("Gleichgewicht", { exact: true })).toBeVisible();
  const [first] = (await card.innerText()).split(/K\d/);
  expect(first).not.toContain("S. ");
});

for (const { what, hash, says, neverSays } of [
  {
    what: "a pnp transistor",
    hash: "#sim=bipolar&type=pnp",
    says: /Löcher/,
    neverSays: /Elektronen diffundieren durch die Basis/,
  },
  {
    what: "a pFET",
    hash: "#sim=mosfet&type=pfet&UGS=0.2",
    says: /Löcher/,
    neverSays: /Elektronen/,
  },
])
  test(`the text of ${what} speaks of the other carriers`, async ({ app }) => {
    await app.open(hash);
    const card = (await measurement(app)).locator("[aria-live=polite]");
    await expect(card).toHaveText(says);
    await expect(card).not.toHaveText(neverSays);
  });

test("pages that are derived or beyond the notes say so", async ({ app }) => {
  await app.open("#sim=junction&U=-5");
  let panel = await measurement(app);
  await expect(
    panel.getByText("abgeleitet aus S. 127, 140", { exact: true }),
  ).toBeVisible();
  await leaveMeasurement(app);
  await goTo(app, "crystal");
  await app.setup(() => app.type("Akzeptoren", "1e16"));
  panel = await measurement(app);
  await expect(panel.getByText("Kompensation", { exact: true })).toBeVisible();
  await expect(
    panel.getByText("über das Skript hinaus", { exact: true }),
  ).toBeVisible();
});

test("the map shows where the device is, moves it and stays", async ({
  app,
}) => {
  await app.open();
  const map = await app.openPanel("Landkarte der Effekte");
  const cells = map.getByRole("img", { name: /^Landkarte über / });
  await expect(cells).toHaveAccessibleName(
    "Landkarte über Spannung U in V und Donatoren ND in cm⁻³. Aktueller Zustand: Gleichgewicht.",
  );
  await drawn(cells);
  await expect(map.getByText("Du bist hier")).toBeVisible();

  const point = map.getByRole("slider", { name: "Zustand auf der Landkarte" });
  await expect(point).toHaveAttribute(
    "aria-valuetext",
    "Spannung U 0 V, Donatoren ND 4,5·10¹⁴ cm⁻³",
  );
  await point.focus();
  for (let i = 0; i < 8; i++) await point.press("ArrowRight");
  await expect(map.getByText("Ideale Diode")).toBeVisible();
  await expect(cells).toHaveAccessibleName(/Ideale Diode\.$/);

  const before = await picture(cells);
  await app.pick("Achsen", "NA über U");
  await changesFrom(cells, before);
  await expect(app.button("Achsen")).toHaveText("NA über U");

  await app.closePanel("Landkarte der Effekte");
  await app.effect("Ideale Diode");
  await expect(app.value("Spannung")).not.toHaveText("0 V");
  // The choice of the axes is kept
  await app.openPanel("Landkarte der Effekte");
  await expect(app.button("Achsen")).toHaveText("NA über U");
});

test("a press on the map puts the device there", async ({ app }) => {
  await app.open();
  const map = await app.openPanel("Landkarte der Effekte");
  const cells = map.getByRole("img", { name: /^Landkarte über / });
  await drawn(cells);
  const { width, height } = await boxOf(cells);
  const position = { x: 0.2 * width, y: 0.5 * height };
  // The picture itself lets the press through to what lies under it
  if (app.phone) await cells.tap({ position, force: true });
  else await cells.click({ position, force: true });
  await expect(
    map.getByRole("slider", { name: "Zustand auf der Landkarte" }),
  ).toHaveAttribute("aria-valuenow", /^(19|20|21)(\.|$)/);
  await expect(map.getByText("Sperrbetrieb")).toBeVisible();
  await app.closePanel("Landkarte der Effekte");
  await expect(app.value("Spannung")).toHaveText(/^−/);
});

test("the axes of the map, each pair by the letters of its quantities", async ({
  app,
}) => {
  await app.open();
  await app.openPanel("Landkarte der Effekte");
  expect(await entriesOf(app, app.button("Achsen"))).toEqual([
    "ND über U",
    "NA über U",
    "T über U",
    "Φ über U",
    "τ₀ über U",
    "NA über ND",
    "ND über T",
    "hν über Φ",
  ]);
});

test("opening the guide sets nothing; its steps set the device, the lens and the chart", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.2");
  const steps = guide(app);
  await steps.open();
  await expect(steps.title).toHaveText(
    "Gedankenexperiment: p und n zusammenbringen",
  );
  await expect(steps.count).toHaveText("Schritt 1 von 17");
  await expect(steps.back).toBeDisabled();
  await expect(app.value("Spannung")).toHaveText("200 mV");

  for (const { title, lens, effect } of [
    {
      title: "Gleichgewicht von Diffusion und Drift",
      lens: "Bänder",
      effect: "Gleichgewicht",
    },
    {
      title: "Kurzes Bahngebiet K3.1",
      lens: "Dichten",
      effect: "Ideale Diode",
    },
    {
      title: "Asymmetrischer Übergang K3.2",
      lens: "Feld und Ladung",
      effect: "Gleichgewicht",
    },
  ]) {
    await app.press(steps.next);
    await expect(steps.title).toHaveText(
      new RegExp(`^${title.replace(" K", "\\s*K")}$`),
    );
    await expect(app.lens).toHaveAccessibleName(`Linse: ${lens}`);
    await app.effect(effect);
  }
  await app.press(steps.back);
  await expect(steps.title).toHaveText(/^Kurzes Bahngebiet/);
  await expect(app.value("Spannung")).toHaveText("300 mV");
  await expect(app.value("Weite des n-Gebiets")).toHaveText("5,00 µm");
});

test("the guide keeps its step while it is closed, one for each simulation", async ({
  app,
}) => {
  await app.open();
  const steps = guide(app);
  await steps.open();
  await steps.goTo(3);
  await app.press(app.button("Anleitung"));
  await expect(steps.title).toHaveCount(0);
  await steps.open();
  await expect(steps.title).toHaveText(/^Kurzes Bahngebiet/);
  await goTo(app, "mosfet");
  await expect(steps.count).toHaveText("Schritt 1 von 17");
  await goTo(app, "junction");
  await expect(steps.title).toHaveText(/^Kurzes Bahngebiet/);
});

test("“Einstellen” sets the step again after a change by hand", async ({
  app,
}) => {
  await app.open();
  const steps = guide(app);
  await steps.open();
  await steps.goTo(3);
  await app.type("Spannung", "-2");
  await app.setup(() => app.type("Temperatur", "400"));
  await app.press(steps.apply);
  await expect(app.value("Spannung")).toHaveText("300 mV");
  await app.setup(() => expect(app.value("Temperatur")).toHaveText("300 K"));
});

test("a step sets the whole device: what it does not name returns to the start", async ({
  app,
}) => {
  await app.open("#sim=junction&T=400&NA=1e16&light=0.5&U=0.2");
  const steps = guide(app);
  await steps.open();
  await steps.goTo(4);
  await app.setup(async () => {
    await expect(app.value("Temperatur")).toHaveText("300 K");
    await expect(app.value("Licht")).toHaveText("0 %");
    await expect(app.value("p-Gebiet")).toHaveText("10¹⁸ cm⁻³");
  });
});

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("a step after a pause: first the diode in forward, then the reverse voltage", async ({
    app,
  }) => {
    await app.open();
    const steps = guide(app);
    await steps.open();
    await steps.goTo(12);
    await app.press(steps.next);
    await expect(app.value("Spannung")).toHaveText("600 mV");
    await expect(app.value("Spannung")).toHaveText("−5,00 V");
    await app.effect("Sperrbetrieb");
  });
});

test("the last step has no next one", async ({ app }) => {
  await app.open("#sim=bipolar");
  const steps = guide(app);
  await steps.open();
  await steps.goTo(13);
  await expect(steps.count).toHaveText("Schritt 13 von 13");
  await expect(steps.next).toBeDisabled();
  await expect(steps.back).toBeEnabled();
});

test("the guide says where to look, on which page, and that constants are changed", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
  const steps = guide(app);
  await steps.open();
  await expect(
    page.getByText(
      "Konstanten geändert: Die Ergebnisse weichen vom Skript ab.",
      { exact: true },
    ),
  ).toBeVisible();
  await steps.goTo(3);
  await expect(
    page.getByText("S. 96, 125–127, 189", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Schau auf die Linse „Dichten“")).toBeVisible();
  await steps.goTo(5);
  await expect(
    page.getByText("Schau auf das Diagramm „Kennlinie“"),
  ).toBeVisible();
});

test("the atoms of the first step move with their slider and its field", async ({
  app,
  page,
}) => {
  await app.open("#sim=crystal");
  const steps = guide(app);
  await steps.open();
  const atoms = page.getByRole("img", { name: "Aus Niveaus werden Bänder" });
  await expect(atoms).toBeVisible();
  const slider = app.slider("Atomabstand");
  await expect(app.value("Atomabstand")).toHaveText("15 %");
  const before = await atoms.innerHTML();
  await slider.press("End");
  await expect(app.value("Atomabstand")).toHaveText("100 %");
  await expect.poll(() => atoms.innerHTML()).not.toBe(before);
  await app.press(steps.next);
  await expect(atoms).toHaveCount(0);
});

test("a constant counts in the measurement and stands in the link at once", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.45");
  await measurement(app);
  const before = await app.computed("Diffusionsspannung").innerText();
  await leaveMeasurement(app);
  const open = await constants(app, /^Material/);
  await open
    .getByRole("textbox", { name: "Bandlücke", exact: true })
    .fill("1,2");
  await app.closeSettings();
  await measurement(app);
  await expect(app.computed("Diffusionsspannung")).not.toHaveText(before);
  await leaveMeasurement(app);
  await written(app.page, /&c\.Wg_Si=1\.2$/);
});
