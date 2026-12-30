import { type App, drawn, expect, test, WITHOUT_MOTION } from "./app";
import { boxOf, middle } from "./bench";
import {
  along,
  clashes,
  like,
  mapOf,
  MAPS,
  mixed,
  noteWriting,
  openMap,
  reference,
  type Rgb,
  seen,
  seenAt,
  show,
  spot,
  texts,
  token,
  wordsIn,
  written,
} from "./pictures";
import { anySpace } from "./spaces";

test.use(WITHOUT_MOTION);

/** Colour and opacity of each case in the map */
const LOOKS = {
  neutral: ["ring", 0.22],
  breakdown: ["kind-pr-border", 0.3],
  "strong breakdown": ["kind-pr-border", 0.45],
  lime: ["kind-wf-border", 0.24],
  "strong lime": ["kind-wf-border", 0.4],
  teal: ["kind-tu-border", 0.26],
  "strong teal": ["kind-tu-border", 0.48],
  violet: ["kind-s-border", 0.28],
  "strong violet": ["kind-s-border", 0.45],
  blue: ["kind-ue-border", 0.28],
  "strong blue": ["kind-ue-border", 0.45],
} as const;
const CASES: Record<string, Record<string, keyof typeof LOOKS>> = {
  crystal: {
    exhaustion: "neutral",
    freezeout: "violet",
    intrinsic: "strong teal",
    compensation: "strong blue",
    ohm: "strong violet",
    saturation: "teal",
    photonWeak: "lime",
    weakInjection: "strong lime",
    strongInjection: "strong violet",
    fieldLight: "blue",
  },
  junction: {
    equilibrium: "neutral",
    zener: "breakdown",
    ideal: "strong teal",
    recombination: "strong violet",
    strong: "blue",
    tunnel: "blue",
    photodiode: "violet",
    solar: "strong lime",
    reverse: "strong blue",
  },
  bipolar: {
    active: "neutral",
    punch: "breakdown",
    inverse: "lime",
    equilibrium: "strong teal",
    cutoff: "violet",
    saturation: "strong blue",
  },
  mosfet: {
    saturation: "neutral",
    subDiode: "breakdown",
    pinch: "lime",
    swapped: "teal",
    cutoff: "violet",
    triode: "strong blue",
  },
};

/** The colours of the cells next to those the reference gives, as a share */
async function rightCells(app: App, sim: string, rows: string[]) {
  const { map } = await openMap(app);
  const image = await seen(map);
  const card = await token(app.page, "card");
  const colours = new Map<string, Rgb>();
  for (const [letter, key] of Object.entries(MAPS.letters![sim]!)) {
    const look = CASES[sim]![key];
    if (look) {
      const [name, opacity] = LOOKS[look];
      colours.set(letter, mixed(await token(app.page, name), card, opacity));
    }
  }
  let [right, all] = [0, 0];
  for (const [iy, row] of rows.entries())
    for (const [ix, letter] of [...row].entries()) {
      const colour = colours.get(letter);
      if (!colour) continue;
      all++;
      const at = image.at(
        ((ix + 0.5) / row.length) * image.width,
        ((iy + 0.5) / rows.length) * image.height,
      );
      if (like(at, colour, 4)) right++;
    }
  return right / all;
}

for (const [name, given] of [
  ["crystal, ND over T", {}],
  ["crystal, hnu over light", { x: "light", y: "hnu" }],
  ["junction, ND over U", {}],
  ["bipolar, UBC over UBE", {}],
  ["mosfet, UDS over UGS", {}],
] as const)
  for (const scheme of name.startsWith("junction")
    ? (["light", "dark"] as const)
    : (["light"] as const))
    test(`the map ${name}, ${scheme}: every cell has the colour of the case that holds there`, async ({
      app,
      page,
    }) => {
      const { sim, axes, expected } = mapOf(name);
      await page.emulateMedia({ colorScheme: scheme });
      await show(app, sim);
      if ("x" in given) {
        await app.openPanel("Landkarte der Effekte");
        await app.pick(/^Achsen: /, "hν über Φ");
      }
      expect(axes).toHaveLength(2);
      // The names and the point cover some cells.
      expect(await rightCells(app, sim, expected.rows)).toBeGreaterThan(0.88);
    });

test("the ends of the map's axes and its present value stand beside it, those of a pFET with their real sign", async ({
  app,
}) => {
  await show(app, "junction");
  const opened = await openMap(app);
  let { panel, point } = opened;
  for (const text of ["−16,0 V", "1,00 V", "10¹⁴ cm⁻³", "10¹⁹ cm⁻³", "0 V"])
    await expect(panel.getByText(text, { exact: true })).toBeVisible();
  // The value stands above the map, over the point
  const value = await boxOf(panel.getByText("0 V", { exact: true }));
  expect(value.y).toBeLessThan((await boxOf(opened.map)).y);
  expect(Math.abs(middle(value).x - middle(await boxOf(point)).x)).toBeLessThan(
    2,
  );
  await expect(panel.getByText(/^Spannung U in V\s*→$/)).toBeVisible();
  await show(app, "mosfet", { type: "pfet" });
  ({ panel, point } = await openMap(app));
  for (const text of ["3,00 V", "−3,00 V", "1,00 V", "−5,00 V"])
    await expect(panel.getByText(text, { exact: true }).first()).toBeVisible();
  await expect(point).toHaveAttribute(
    "aria-valuetext",
    "Gate-Source-Spannung UGS −1,00 V, Drain-Source-Spannung UDS −1,00 V",
  );
});

for (const [sim, lens, titles] of [
  [
    "junction",
    "bands",
    ["Energy W in eV, 0 at W_F on the left", "Position x →"],
  ],
  [
    "junction",
    "field",
    [
      "Space charge ϱ in As/cm³",
      "Field strength E in kV/cm",
      "Potential φ in V",
    ],
  ],
  ["junction", "densities", ["Densities n, p in cm⁻³ (log)"]],
  ["junction", "minorities", ["Minorities n_p, p_n in cm⁻³ (linear)"]],
  ["bipolar", "currents", ["Width of the bands ∝ current density"]],
  [
    "mosfet",
    "cross",
    [
      "Energy W in eV, 0 at W_F in the substrate",
      "Densities n, p in cm⁻³ (log)",
      "Depth y →",
      "Gate",
      "Oxide",
      "Substrate · Strong inversion",
    ],
  ],
  [
    "mosfet",
    "along",
    [
      "Channel voltage U in V",
      "Channel charge Q_K in As/cm²",
      "Conduction band W_L in eV, 0 at the source",
      "Position x in the channel, source → drain",
    ],
  ],
] as const)
  test.describe(() => {
    test.use({ locale: "en-US" });
    test(`English: ${sim}, ${lens}`, async ({ page }) => {
      await noteWriting(page);
      await page.goto(`/#sim=${sim}&lens=${lens}`);
      const picture = page.getByRole("img", { name: /^Lens: / });
      await drawn(picture);
      const words = await texts(picture);
      for (const title of titles) expect(words).toContain(title);
      const { width, height } = await boxOf(picture);
      expect(clashes(await written(picture), width, height)).toEqual([]);
    });
  });

test("a shadow stays as a line below the curve of the present state, in the lens and in the chart", async ({
  app,
  page,
}) => {
  await noteWriting(page);
  await show(app, "junction");
  await app.press(app.button("Schatten"));
  await app.type("Spannung", "-5");
  const [ring, front, red] = [
    await token(page, "ring"),
    await token(page, "foreground"),
    await token(page, "accent-red"),
  ];
  // The bands at the right end, once for each state
  const rows = async (colour: Rgb) => {
    const lens = await seen(app.lens);
    const found = [];
    for (let y = 20; y < lens.height - 20; y += 0.5)
      if (like(lens.at(0.93 * lens.width, y), colour, 30)) found.push(y);
    return found;
  };
  await expect
    .poll(async () => (await rows(ring)).length, "the bands of the shadow")
    .toBeGreaterThan(2);
  // In reverse the bands of the n region lie lower than without a voltage
  expect((await rows(front))[0]!).toBeGreaterThan((await rows(ring))[0]!);
  const chart = page.getByRole("img", { name: /^Kennlinie/ });
  const image = await seen(chart);
  // Its own point, left of 0 V, and that of the shadow, in grey
  const [point, shadow] = [spot(image, red, 30), spot(image, ring, 8)];
  expect(point.size).toBeGreaterThan(50);
  expect(shadow.size).toBeGreaterThan(20);
  expect(point.x).toBeLessThan(0.45 * image.width);
});

test("a guide in a chart names its value; one outside the axis stands in words below the chart", async ({
  app,
}) => {
  await show(app, "bipolar");
  const panel = app.panel("Messung");
  await app.pick(/^Diagramm wählen/, "β über f");
  const chart = panel.getByRole("img", { name: /^β über f/ });
  const inside = async (text: RegExp) => {
    const box = await boxOf(chart);
    const at = await boxOf(panel.getByText(text).first());
    return (
      at.y < box.y + box.height && at.x + at.width <= box.x + box.width + 1
    );
  };
  expect(await inside(/^f_?β|^f_?B/)).toBe(true);
  await show(app, "bipolar", { UBE: 0.25, WB: 1e-3 });
  await expect(panel.getByText(anySpace(/38,8 Hz/)).first()).toBeVisible();
  expect(await inside(anySpace(/38,8 Hz/))).toBe(false);
});

test("the legend of a chart names its curves with a line in their colours", async ({
  app,
  page,
}) => {
  await show(app, "junction", { U: 0.45 });
  const panel = app.panel("Messung");
  await app.pick(/^Diagramm wählen/, "Kapazitäten über U");
  for (const [name, colour] of [
    ["C′s", "kind-tu-border"],
    ["C′D", "kind-s-border"],
  ] as const) {
    const label = panel.getByText(name, { exact: true });
    await expect(label.first()).toBeVisible();
    const row = await seen(label.first().locator(".."));
    expect(spot(row, await token(page, colour), 20).size).toBeGreaterThan(12);
  }
});

test.describe(() => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("dots run along the wires with the current: the other way for the other sign, none without", async ({
    app,
    page,
  }) => {
    const front = await token(page, "foreground");
    // Middles of the dots on the wire left of the device, from its middle down
    const dots = async () => {
      const device = await boxOf(app.device);
      const image = await seenAt(page, {
        x: Math.floor(device.x) - 16,
        y: Math.floor(device.y + device.height / 2) + 6,
        width: 16,
        height: 240,
      });
      const rows: number[] = [];
      for (let y = 0.5; y < image.height; y++) {
        let dark = 0;
        for (let x = 0.5; x < image.width; x++)
          if (like(image.at(x, y), front, 60)) dark++;
        if (dark >= 2) rows.push(y);
      }
      return rows
        .filter((y) => !rows.includes(y - 1))
        .map((y) => {
          let end = y;
          while (rows.includes(end + 1)) end++;
          return (y + end) / 2;
        });
    };
    await show(app, "junction");
    expect(await dots(), "no current, no dots").toEqual([]);
    for (const [U, down] of [
      ["0.45", false],
      ["-5", true],
    ] as const) {
      await show(app, "junction", { U });
      await app.press(app.button("Pause"));
      const before = await dots();
      expect(before.length).toBeGreaterThan(5);
      for (const [i, y] of before.entries())
        if (i) expect(y - before[i - 1]!).toBeCloseTo(24, -0.5);
      // A few steps are less than half the way to the next dot.
      for (let i = 0; i < 5; i++) await app.press(app.button("Schritt vor"));
      await expect.poll(dots).not.toEqual(before);
      const after = await dots();
      const way = (((after[2]! - before[2]!) % 24) + 24) % 24;
      if (down) {
        expect(way).toBeGreaterThan(0.5);
        expect(way).toBeLessThan(12);
      } else {
        expect(way).toBeGreaterThan(12);
        expect(way).toBeLessThan(23.5);
      }
    }
  });
});

test("across the channel the Fermi level of the substrate shows in full, over the line of 0 eV", async ({
  app,
  page,
}) => {
  await noteWriting(page);
  await show(app, "mosfet");
  const zero = (await written(app.lens)).find(({ text }) => text === "0")!;
  const grid = await token(page, "grid");
  const image = await seen(app.lens);
  // The line lies just below its number.
  const shares = [];
  for (let y = zero.y + 3; y < zero.y + 12; y += 0.5)
    shares.push(
      along(image, grid, [0.25 * image.width, y], [0.9 * image.width, y], 3),
    );
  expect(Math.max(...shares)).toBeGreaterThan(0.2);
  expect(Math.max(...shares)).toBeLessThan(0.6);
});

type Drawing = {
  area: [left: number, top: number, right: number, bottom: number];
  titles: { x: string; y: string };
  x: [string, number][];
  y: [string, number][];
  point: { x: number; y: number } | null;
};

const DRAWINGS = reference<Record<string, unknown>, Drawing>("pictures-charts");
const CHARTS: Record<string, [key: string, name: string, log?: boolean][]> = {
  crystal: [
    ["densityT", "Dichte über T"],
    ["sigmaT", "Leitfähigkeit über T"],
    ["drift", "Driftgeschwindigkeit über Feld"],
    ["mobility", "Beweglichkeit über Dotierung"],
  ],
  junction: [
    ["iv", "Kennlinie", true],
    ["caps", "Kapazitäten über U"],
    ["invC2", "1/Cs² über U"],
    ["freq", "CD und gd über f"],
  ],
  bipolar: [
    ["output", "Ausgangskennlinien", false],
    ["transfer", "Übertragungskennlinie", true],
    ["betaIc", "B über IC"],
    ["betaF", "β über f"],
  ],
  mosfet: [
    ["output", "Ausgangskennlinien", false],
    ["transfer", "Übertragungskennlinie", true],
    ["cv", "C(V)"],
    ["gateCaps", "Gate-Kapazität über UDS"],
  ],
};

for (const [sim, charts] of Object.entries(CHARTS))
  test(`${sim}: numbers, titles and operating point stand in every chart where they belong`, async ({
    app,
    page,
  }) => {
    await show(app, sim);
    const red = await token(page, "accent-red");
    for (const [key, name, log] of charts) {
      const { expected } = DRAWINGS.cases.find(
        (one) =>
          one.sim === sim &&
          one.chart === key &&
          one.log === log &&
          !Object.keys(one.given).length,
      )!;
      const chart = app.panel("Messung").getByRole("img", {
        name: new RegExp(`^${name.replace(/[()]/g, ".")}\\.`),
      });
      if (!(await chart.isVisible())) await app.pick(/^Diagramm wählen/, name);
      await expect(chart).toBeVisible();
      const { width } = await boxOf(chart);
      // The reference is 300 px wide.
      const [left] = expected.area;
      const across = (x: number) =>
        left + ((x - left) * (width - left - 8)) / (300 - left - 8);
      const words = await wordsIn(chart);
      const near = (text: string, x: number, y: number) =>
        words.some(
          (word) =>
            word.text === text &&
            Math.abs(word.x + word.width / 2 - x) < 3 &&
            Math.abs(word.y + word.height / 2 - y) < 4,
        );
      for (const [text, x] of expected.x)
        expect(near(text, across(x), 162), `${name}: ${text} below`).toBe(true);
      for (const [text, y] of expected.y)
        expect(
          words.some(
            (word) =>
              word.text === text &&
              Math.abs(word.x + word.width - left + 4) < 3 &&
              Math.abs(word.y + word.height / 2 - y) < 4,
          ),
          `${name}: ${text} at the left`,
        ).toBe(true);
      const all = words
        .map(({ text }) => text)
        .join("")
        .replaceAll(" ", "");
      for (const title of [expected.titles.x, expected.titles.y])
        expect(all).toContain(title.replace(/[_ ]/g, ""));
      if (!expected.point) continue;
      const [x, { y }] = [across(expected.point.x), expected.point];
      const point = spot(await seen(chart), red, 60, { x, y, within: 6 });
      // A disc with a radius of 4.5 inside its edge
      expect(point.size, name).toBeGreaterThan(45);
      expect(Math.hypot(point.x - x, point.y - y), name).toBeLessThan(1.2);
    }
  });
