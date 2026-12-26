import { expect, test, WITHOUT_MOTION } from "./app";
import {
  deviceArea,
  inOrder,
  junction,
  mark,
  MARKS,
  measurement,
  pickChart,
  readAt,
  showsHints,
  type Hint,
} from "./junction";
import { anySpace } from "./spaces";

test.use(WITHOUT_MOTION);

type Case = {
  title: string;
  link: string[];
  /** Number in the guide and pages; without them the card shows neither */
  id?: string;
  pages?: string;
  text: string;
  hints: Hint[];
};

const TUNNEL = ["NA=1e19", "ND=1e19"];
const THERMAL = ["ND=1e15", "tau0=1e-8", "T=450", "U=-16"];

const CASES: Case[] = [
  {
    title: "Gleichgewicht",
    link: [],
    text: "Ohne Spannung und Licht heben sich Diffusion und Drift auf",
    hints: ["Asymmetrischer Übergang"],
  },
  {
    title: "Rekombination in der RLZ",
    link: ["U=0.2"],
    id: "K3.3",
    pages: "S. 138–139",
    text: "Bei kleiner Spannung überwiegt die Rekombination",
    hints: ["Wärme statt Licht", "Asymmetrischer Übergang"],
  },
  {
    title: "Ideale Diode",
    link: ["U=0.35"],
    id: "K3.3",
    pages: "S. 138–139",
    text: "Diffusion der injizierten Minoritäten",
    hints: ["Diffusionskapazität", "Wärme statt Licht"],
  },
  {
    title: "Starke Injektion",
    link: ["U=0.9"],
    id: "K3.3",
    pages: "S. 138–139",
    text: "Die injizierten Minoritäten erreichen die Dotierung",
    hints: ["Diffusionskapazität", "Wärme statt Licht"],
  },
  {
    title: "Sperrbetrieb",
    link: ["U=-5"],
    id: "K3.4",
    pages: "abgeleitet aus S. 127, 140",
    text: "Die Barriere ist erhöht",
    hints: ["Generationsstrom", "Sperrschichtkapazität"],
  },
  {
    title: "Zener-Effekt",
    link: ["ND=5e17", "U=-5"],
    id: "K3.5",
    pages: "S. 143–149",
    text: "Bei hoher Dotierung überlappen die Bänder",
    hints: ["Sperrschichtkapazität", "Langes Bahngebiet"],
  },
  {
    title: "Zener und Lawine",
    link: ["ND=3.5e17", "U=-7"],
    id: "K3.5",
    pages: "S. 143–149",
    text: "Zwischen 5 und 6 V wirken beide Effekte",
    hints: ["Sperrschichtkapazität", "Langes Bahngebiet"],
  },
  {
    title: "Lawinendurchbruch",
    link: ["ND=1e17", "U=-16"],
    id: "K3.5",
    pages: "S. 143–149",
    text: "Über etwa 6 V entsteht eine Stoßionisations-Kaskade",
    hints: ["Sperrschichtkapazität", "Langes Bahngebiet"],
  },
  {
    title: "Tunneldiode",
    link: [...TUNNEL, "U=0.1"],
    id: "K3.6",
    pages: "S. 174",
    text: "Beide Seiten extrem hoch dotiert",
    hints: ["Langes Bahngebiet"],
  },
  {
    title: "Thermischer Durchbruch",
    link: THERMAL,
    id: "K3.7",
    pages: "S. 133–135, 142",
    text: "Der Sperrstrom heizt den Übergang auf",
    hints: ["Sperrschichtkapazität", "Langes Bahngebiet"],
  },
  {
    title: "Übergang verschwindet",
    link: ["material=Ge", "NA=1e14", "ND=1e14", "T=450"],
    id: "K3.8",
    pages: "abgeleitet aus S. 44, 117",
    text: "erreicht die schwächere Dotierung",
    hints: ["Wärme"],
  },
  {
    title: "Fotodiode",
    link: ["light=0.6", "U=-2"],
    id: "K3.12",
    pages: "S. 140, 179",
    text: "In Sperr ist der Photostrom proportional zum Licht",
    hints: ["Sperrschichtkapazität", "Asymmetrischer Übergang"],
  },
  {
    title: "Solarzelle",
    link: ["light=0.6", "U=0.4"],
    id: "K3.12",
    pages: "S. 140, 179",
    text: "Zwischen 0 und der Leerlaufspannung",
    hints: ["Diffusionskapazität", "Wärme statt Licht"],
  },
  {
    title: "Schottky-Diode",
    link: ["metal=1", "ND=1e16", "U=0.25"],
    id: "K3.14",
    pages: "S. 175–178",
    text: "Metall statt p-Gebiet",
    hints: [],
  },
];

for (const { title, link, id, pages, text, hints } of CASES)
  test(`${title}: named in the device, explained on the card`, async ({
    app,
  }) => {
    await app.open(junction(...link));
    await app.effect(title);
    const panel = await measurement(app);
    await expect(panel).toHaveText(
      inOrder(title, ...(id ? [id] : []), text, ...(pages ? [pages] : [])),
    );
    if (!id) await expect(panel).not.toContainText("S. ");
    await showsHints(panel, hints);
  });

const MORE_HINTS: { rule: string; link: string[]; hints: Hint[] }[] = [
  {
    rule: "A region much shorter than L is named",
    link: ["Wn=5e-4", "U=0.3"],
    hints: ["Kurzes Bahngebiet", "Wärme statt Licht"],
  },
  {
    rule: "With a metal no short region is named: the minorities do not carry its current",
    link: ["metal=1", "ND=1e16", "U=0.25", "Wn=5e-4"],
    hints: [],
  },
  {
    rule: "Germanium in reverse: diffusion current",
    link: ["material=Ge", "U=-5"],
    hints: ["Diffusionsstrom", "Sperrschichtkapazität"],
  },
  {
    rule: "A direct semiconductor glows",
    link: ["material=GaAs", "ND=1e16", "U=1.3"],
    hints: ["Leuchten", "Diffusionskapazität"],
  },
  {
    rule: "Another temperature is named",
    link: ["U=0.3", "T=340"],
    hints: ["Diffusionskapazität", "Wärme"],
  },
];

for (const { rule, link, hints } of MORE_HINTS)
  test(rule, async ({ app }) => {
    await app.open(junction(...link));
    await showsHints(await measurement(app), hints);
  });

test("The card names the series resistance where it flattens the characteristic", async ({
  app,
}) => {
  await app.open(junction("NA=1e18", "ND=1e17", "Wn=1e-4", "U=0.8"));
  await app.effect("Ideale Diode");
  const panel = await measurement(app);
  await expect(panel).toContainText("Am Bahnwiderstand fällt schon mehr als");
});

test("The tunnel diode conducts in reverse, too: the bands overlap without a voltage", async ({
  app,
}) => {
  await app.open(junction(...TUNNEL, "U=-0.1"));
  await app.effect("Zener-Effekt");
  // Slope e · 5 A/cm² / 0.1 V through the origin (notes p. 174), less the bulk resistance
  await expect(app.computed("Stromdichte")).toHaveText("−13,0 A/cm²");
});

test("The tunnel diode has no breakdown voltage to go to: it conducts from 0 V on", async ({
  app,
}) => {
  await app.open(junction(...TUNNEL, "U=0.1"));
  await expect(mark(app, MARKS.ideal)).toBeVisible();
  await expect(mark(app, MARKS.breakdown)).toHaveCount(0);
  await app.type("Spannung", "-2");
  const panel = await measurement(app);
  await expect(panel).toContainText("im Vergleich zu U/I = ");
  await expect(panel).not.toContainText("Durchbruchspannung");
});

test("The hump of the tunnel diode has a negative differential resistance", async ({
  app,
}) => {
  await app.open(junction(...TUNNEL, "U=0.2"));
  await app.effect("Tunneldiode");
  await expect(await measurement(app)).toHaveText(
    anySpace(/r′d = −0,\d+ Ω·cm²/),
  );
  await app.type("Spannung", "90m");
  await expect(await measurement(app)).toHaveText(
    anySpace(/r′d = 0,\d+ Ω·cm²/),
  );
});

const NOTES: { rule: string; link: string[]; shown?: string }[] = [
  {
    rule: "forward: the differential resistance beside the one of the line to the origin",
    link: ["U=0.35"],
    shown: "r′d = 354 Ω·cm² im Vergleich zu U/I = 4 430 Ω·cm²",
  },
  {
    rule: "breakdown: the breakdown voltage",
    link: ["ND=5e17", "U=-5"],
    shown: "Durchbruchspannung: 4,44 V",
  },
  { rule: "without a voltage: none", link: [] },
];

for (const { rule, link, shown } of NOTES)
  test(`Note below the characteristic, ${rule}`, async ({ app }) => {
    await app.open(junction(...link));
    const panel = await measurement(app);
    await expect(
      panel.getByRole("img", { name: /^Kennlinie\. U = / }),
    ).toBeVisible();
    if (shown) await expect(panel).toContainText(shown);
    else await expect(panel).not.toHaveText(/r′d|Durchbruchspannung/);
  });

const PRESETS: { name: string; effect: string; values: [string, string][] }[] =
  [
    {
      name: "Diode in Durchlass",
      effect: "Ideale Diode",
      values: [
        ["Spannung", "450 mV"],
        ["Barriere", "283 mV"],
      ],
    },
    {
      name: "Z-Diode",
      effect: "Zener-Effekt",
      values: [
        ["Stromdichte", "−8,32 A/cm²"],
        ["Diffusionsspannung", "913 mV"],
        ["Barriere", "5,90 V"],
        ["Größte Feldstärke", "773 kV/cm"],
      ],
    },
    {
      name: "Tunneldiode",
      effect: "Tunneldiode",
      values: [
        ["Stromdichte", "5,00 A/cm²"],
        ["Größte Feldstärke", "1,20 MV/cm"],
      ],
    },
    {
      name: "Schottky-Diode",
      effect: "Schottky-Diode",
      values: [
        ["Stromdichte", "0,235 A/cm²"],
        ["Diffusionsspannung", "474 mV"],
        ["Barriere", "228 mV"],
        ["Größte Feldstärke", "26,3 kV/cm"],
      ],
    },
    {
      name: "Solarzelle",
      effect: "Solarzelle",
      values: [
        ["Stromdichte", "−0,0153 A/cm²"],
        ["Barriere", "327 mV"],
      ],
    },
    {
      name: "Leuchtdiode",
      effect: "Starke Injektion",
      values: [
        ["Stromdichte", "11,4 A/cm²"],
        ["Diffusionsspannung", "1,28 V"],
        ["Barriere", "25,8 mV"],
      ],
    },
  ];

for (const { name, effect, values } of PRESETS)
  test(`Preset "${name}" shows its values`, async ({ app }) => {
    await app.open(junction());
    await app.pick("Voreinstellungen", new RegExp(`^${name}`));
    await app.effect(effect);
    for (const [quantity, value] of values)
      await expect(app.computed(quantity)).toHaveText(value);
  });

test("The marks stand where the case begins", async ({ app }) => {
  await app.open(junction("ND=1e17"));
  await app.press(mark(app, MARKS.strong));
  await app.effect("Starke Injektion");
  await app.press(mark(app, MARKS.ideal));
  await app.effect("Ideale Diode");
  await app.press(mark(app, MARKS.breakdown));
  await app.effect("Lawinendurchbruch");
  await expect(app.value("Spannung")).toHaveText("−11,8 V");
});

test("A metal has no mark for injection, only one for the breakdown", async ({
  app,
}) => {
  await app.open(junction("metal=1", "ND=1e17"));
  await expect(mark(app, MARKS.breakdown)).toBeVisible();
  await expect(mark(app, MARKS.ideal)).toHaveCount(0);
  await expect(mark(app, MARKS.strong)).toHaveCount(0);
});

test("A breakdown beyond the end of the slider has no mark", async ({
  app,
}) => {
  await app.open(junction());
  await expect(mark(app, MARKS.strong)).toBeVisible();
  await expect(mark(app, MARKS.breakdown)).toHaveCount(0);
});

const WAVELENGTHS: {
  rule: string;
  link: string[];
  text: string;
  old?: boolean;
}[] = [
  {
    rule: "gallium arsenide, infrared",
    link: ["material=GaAs", "ND=1e16", "U=1.3"],
    text: "λ = 867 nm, infrarot",
  },
  {
    rule: "gallium nitride, ultraviolet",
    link: ["material=GaN", "ND=1e16", "U=3.2"],
    text: "λ = 360 nm, ultraviolett",
  },
  {
    rule: "a visible one has a colour and no word",
    link: ["material=GaAs", "ND=1e16", "U=1.9", "c.Wg_GaAs=2"],
    text: "λ = 620 nm",
  },
  {
    rule: "infrared from 760 nm on",
    link: ["material=GaAs", "ND=1e16", "U=1.5", "c.Wg_GaAs=1.6"],
    text: "λ = 775 nm, infrarot",
  },
];

for (const { rule, link, text } of WAVELENGTHS)
  test(`Wavelength of the glowing junction: ${rule}`, async ({ app }) => {
    await app.open(junction(...link));
    await expect(app.button(/^λ = .*, Wellenlänge$/)).toHaveText(text);
  });

for (const [rule, link] of [
  ["without a current", ["material=GaAs", "ND=1e16"]],
  ["in silicon", ["U=0.9"]],
  ["with a metal", ["material=GaAs", "ND=1e16", "metal=1", "U=0.6"]],
] as const)
  test(`No light ${rule}`, async ({ app }) => {
    await app.open(junction(...link));
    await expect(app.button(/^w = /)).toBeVisible();
    await expect(app.button(/^λ = /)).toHaveCount(0);
  });

test("The wavelength opens its formula", async ({ app }) => {
  await app.open(junction("material=GaAs", "ND=1e16", "U=1.3"));
  await app.press(app.button(/^λ = /));
  await expect(
    app.page.getByRole("dialog", { name: /Wellenlänge/ }),
  ).toContainText("867 nm");
});

for (const [rule, link] of [
  ["of both sides", ["U=-5"]],
  ["towards a metal", ["metal=1", "ND=1e16"]],
] as const)
  test(`The width of the depletion zone opens its formula, ${rule}`, async ({
    app,
  }) => {
    await app.open(junction(...link));
    const width = app.button(/^w = /);
    const value = (await width.textContent())!.replace(/^.*= /s, "");
    await app.press(width);
    const formula = app.page.getByRole("dialog", { name: /Weite der RLZ/ });
    await expect(formula).toContainText(value);
  });

test("Capacitances: both curves in the legend, their values in the description", async ({
  app,
}) => {
  await app.open(junction("U=0.4"));
  await pickChart(app, "Kapazitäten über U");
  const chart = app.panel("Messung").getByRole("img", {
    name: "Kapazitäten über U. C′s = 10,7 nF/cm², C′D = 155 nF/cm²",
  });
  await expect(chart).toBeVisible();
  await expect(app.panel("Messung").getByRole("tablist")).toHaveCount(0);
});

test("In reverse no minorities are stored: no diffusion capacitance", async ({
  app,
}) => {
  await app.open(junction("U=-3"));
  await pickChart(app, "Kapazitäten über U");
  await expect(
    app.panel("Messung").getByRole("img", {
      name: "Kapazitäten über U. C′s = 3,19 nF/cm², C′D = 0 pF/cm²",
    }),
  ).toBeVisible();
});

test("1/C_s² over U reads the diffusion voltage, whatever the voltage", async ({
  app,
}) => {
  await app.open(junction("U=-3"));
  await pickChart(app, "1/Cs² über U");
  const chart = app
    .panel("Messung")
    .getByRole("img", { name: "1/Cs² über U. UD = 732 mV" });
  await expect(chart).toContainText("UD = 732 mV");
  await app.type("Spannung", "0,9");
  await expect(chart).toContainText("UD = 732 mV");
});

test("Over the frequency: values at the operating point, corner at 1/(2πτ)", async ({
  app,
}) => {
  await app.open(junction("U=0.4"));
  await pickChart(app, "CD und gd über f");
  await expect(
    app.panel("Messung").getByRole("img", {
      name: "CD und gd über f. g′d = 18,3 mS/cm², C′D = 155 nF/cm², τ = 8,65 µs",
    }),
  ).toContainText("1/(2πτ) = 18,4 kHz");
});

test("The scale of the characteristic is kept while another chart is shown", async ({
  app,
}) => {
  await app.open(junction("U=0.4"));
  const linear = app
    .panel("Messung")
    .getByRole("tab", { name: "linear", exact: true });
  await expect(linear).toHaveAttribute("aria-selected", "false");
  await app.press(linear);
  await expect(linear).toHaveAttribute("aria-selected", "true");
  await pickChart(app, "Kapazitäten über U");
  await expect(linear).toHaveCount(0);
  await pickChart(app, "Kennlinie");
  await expect(linear).toHaveAttribute("aria-selected", "true");
});

const READ: { lens: string; p: string; n: string }[] = [
  {
    lens: "Bänder",
    p: "n = 225 cm⁻³ · p = 10¹⁸ cm⁻³ · E = 0 V/cm · WL − WF = 1,04 eV",
    n: "n = 4,5·10¹⁴ cm⁻³ · p = 5·10⁵ cm⁻³ · E = 0 V/cm · WL − WF = 0,306 eV",
  },
  {
    lens: "Feld und Ladung",
    p: "n = 225 cm⁻³ · p = 10¹⁸ cm⁻³ · E = 0 V/cm · ϱ = 0 A·s/cm³",
    n: "n = 4,5·10¹⁴ cm⁻³ · p = 5·10⁵ cm⁻³ · E = 0 V/cm · ϱ = 0 A·s/cm³",
  },
  {
    lens: "Dichten",
    p: "n = 225 cm⁻³ · p = 10¹⁸ cm⁻³ · E = 0 V/cm",
    n: "n = 4,5·10¹⁴ cm⁻³ · p = 5·10⁵ cm⁻³ · E = 0 V/cm",
  },
];

test("The read head reads the densities, the field and what the lens shows", async ({
  app,
}) => {
  await app.open(junction());
  for (const { lens, p, n } of READ) {
    await app.pickLens(lens);
    await readAt(app, 0.05);
    await expect(app.page.getByText(p, { exact: true })).toBeVisible();
    await readAt(app, 0.95);
    await expect(app.page.getByText(n, { exact: true })).toBeVisible();
  }
});

test("With a voltage the read head names the Fermi level of the electrons", async ({
  app,
}) => {
  await app.open(junction("U=-8"));
  await readAt(app, 0.95);
  await expect(
    app.page.getByText(
      "n = 4,5·10¹⁴ cm⁻³ · p = 4,59·10⁵ cm⁻³ · E = 0 V/cm · WL − WFn = 0,306 eV",
      { exact: true },
    ),
  ).toBeVisible();
});

test("In the metal only the field is read: it has no bands and no such densities", async ({
  app,
}) => {
  await app.open(junction("metal=1", "ND=1e16", "U=0.25"));
  for (const [lens, read] of [
    ["Bänder", "E = 0 V/cm"],
    ["Feld und Ladung", "E = 0 V/cm · ϱ = 0 A·s/cm³"],
    ["Dichten", "E = 0 V/cm"],
  ] as const) {
    await app.pickLens(lens);
    await readAt(app, 0.05);
    await expect(app.page.getByText(read, { exact: true })).toBeVisible();
  }
  await readAt(app, 0.95);
  await expect(app.page.getByText(/^n = 10¹⁶ cm⁻³ · p = /)).toBeVisible();
});

test("Only light at the depletion zone and about L beside it gives a current", async ({
  app,
}) => {
  await app.open(junction("light=0.6", "U=-2", "Wn=0.1"));
  await expect(app.computed("Stromdichte")).toHaveText(/^−0,0\d+ A\/cm²$/);
  await app.open(junction("light=0.6", "U=-2", "Wn=0.1", "lamp=0.98"));
  await expect(app.computed("Stromdichte")).toHaveText(/·10⁻. A\/cm²$/);
});

test("Shift and the arrow keys move the lamp, and the current follows", async ({
  app,
}) => {
  await app.open(junction("light=0.6", "U=-2"));
  const area = deviceArea(app);
  await expect(area).toHaveAccessibleName(
    /Umschalt und Pfeiltasten verschieben die Lampe\.$/,
  );
  const current = app.computed("Stromdichte");
  const before = await current.textContent();
  await area.focus();
  for (let step = 0; step < 10; step++)
    await app.page.keyboard.press("Shift+ArrowRight");
  await expect(current).not.toHaveText(before!);
  await expect(app.page).toHaveURL(/lamp=/);
});

test("Photons below the band gap give no current", async ({ app }) => {
  await app.open(junction("light=0.6", "U=-2", "hnu=1"));
  await app.effect("Sperrbetrieb");
  await expect(app.computed("Stromdichte")).toHaveText(/·10⁻⁸ A\/cm²$/);
});

test("Another material: the voltage goes to the end of its own slider", async ({
  app,
}) => {
  await app.open(junction("material=GaAs", "ND=1e16", "U=1.3"));
  await app.pick(/Material wählen$/, /^Si/);
  await expect(app.value("Spannung")).toHaveText("1,00 V");
});

test("The voltage stops where the current passes the limit", async ({
  app,
}) => {
  const thin = ["Wp=1e-4", "Wn=1e-4", "ND=1e18"];
  await app.open(junction(...thin));
  await app.type("Spannung", "1");
  await expect(
    app.page.getByText("Grenze erreicht", { exact: true }),
  ).toBeVisible();
  await expect(app.computed("Stromdichte")).toHaveText(/^(10\s000|9\s9\d0) A/);
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("Regions, effect, marks and notes have English names", async ({
    page,
    app,
  }) => {
    await page.goto(`/${junction("ND=5e17", "U=-5")}`);
    await expect(
      page.getByRole("img", { name: "Effect: Zener effect" }),
    ).toBeVisible();
    await expect(app.button("p region")).toBeVisible();
    for (const name of ["p region", "n region", "Voltage", "Light"])
      await expect(app.slider(name)).toBeVisible();
    for (const name of [
      "Breakdown voltage",
      "Start of the ideal slope",
      "Start of high-level injection",
    ])
      await expect(app.button(`${name}: move the slider there`)).toBeVisible();
    await expect(
      page.getByText("Depletion zone stretched", { exact: true }),
    ).toBeVisible();
    await expect(app.panel("Measurement")).toContainText(
      "Breakdown voltage: 4,44 V",
    );
  });
});
