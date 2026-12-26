import type { Page } from "@playwright/test";
import {
  changesFrom,
  drawn,
  expect,
  frames,
  picture,
  test,
  WITHOUT_MOTION,
  type App,
} from "./app";
import { boxOf, middle, surface } from "./bench";
import {
  along,
  clashes,
  column,
  like,
  link,
  mixed,
  noteWriting,
  openMap,
  reference,
  seen,
  seenAt,
  show,
  spot,
  texts,
  timesDrawn,
  token,
  written,
  wordsIn,
  writtenIn,
  type Rgb,
} from "./pictures";
import { prepare } from "./time";

test.use(WITHOUT_MOTION);

const MAPS = reference<Record<string, unknown>, { rows: string[] }>(
  "pictures-map",
);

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
    zenerAvalanche: "strong breakdown",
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

const mapOf = (name: string) =>
  MAPS.cases.find((one) => one.name.startsWith(name))!;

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
        await app.pick("Achsen", "hν über Φ");
      }
      expect(axes).toHaveLength(2);
      // The names and the point cover some cells.
      expect(await rightCells(app, sim, expected.rows)).toBeGreaterThan(0.88);
    });

test("in the map each area has its name once, wholly inside the area and never under the point", async ({
  app,
  page,
}) => {
  await noteWriting(page);
  for (const name of [
    "junction, ND over U",
    "mosfet, UDS over UGS",
    "crystal, ND over T",
  ]) {
    const { sim, expected } = mapOf(name);
    await show(app, sim);
    const { panel, map, point } = await openMap(app);
    const { width, height } = await boxOf(map);
    const names = await writtenIn(panel, map);
    expect(names.length).toBeGreaterThan(2);
    expect(clashes(names, width, height)).toEqual([]);
    const cells = new Map<string, string>();
    const dot = await boxOf(point);
    const at = await boxOf(map);
    for (const { text, x0, x1, y, height: size, turned } of names) {
      const [left, right] = turned ? [x0 - 6, x0 + 6] : [x0, x1];
      const [top, bottom] = turned
        ? [y - size / 2, y + size / 2]
        : [y - 6, y + 6];
      const under = new Set<string>();
      for (let px = left; px <= right; px += 2)
        for (let py = top; py <= bottom; py += 2) {
          const row = expected.rows[Math.floor((py / height) * 33)]!;
          under.add(row[Math.floor((px / width) * 51)]!);
        }
      under.delete(".");
      expect([...under], `${text} lies in one area`).toHaveLength(1);
      const [letter] = under as Set<string>;
      expect(cells.get(letter!) ?? text).toBe(text);
      cells.set(letter!, text);
      const [px, py] = [middle(dot).x - at.x, middle(dot).y - at.y];
      const gap = Math.hypot(
        Math.max(0, left - px, px - right),
        Math.max(0, top - py, py - bottom),
      );
      expect(gap, `${text} beside the point`).toBeGreaterThan(8);
    }
  }
});

test("a dragged point takes the device along; the names stand still until it reaches them", async ({
  app,
  page,
}) => {
  await noteWriting(page);
  await show(app, "junction");
  const { panel, map, point } = await openMap(app);
  const box = await boxOf(map);
  const cells = () =>
    map.evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  const before = await cells();
  const placeOf = async (name: string) =>
    (await writtenIn(panel, map)).find(({ text }) => text === name)!;
  const [reverse, zener] = [
    await placeOf("Sperrbetrieb"),
    await placeOf("Zener-Effekt"),
  ];
  const to = (x: number, y: number) =>
    page.mouse.move(box.x + x, box.y + y, { steps: 6 });
  await to(30, box.height - 30);
  await page.mouse.down();
  await expect(point).toHaveAttribute("aria-valuetext", /^Spannung U −1\d,/);
  await expect(app.value("Spannung")).toHaveText(/^−1\d,/);
  expect(await placeOf("Sperrbetrieb")).toEqual(reverse);
  await to((reverse.x0 + reverse.x1) / 2, reverse.y);
  await expect.poll(() => placeOf("Sperrbetrieb")).not.toEqual(reverse);
  expect(await placeOf("Zener-Effekt")).toEqual(zener);
  await page.mouse.up();
  const { x } = middle(await boxOf(point));
  await to(20, 20);
  expect(middle(await boxOf(point)).x).toBe(x);
  // Along its axes the map stays the same
  expect(await cells()).toBe(before);
});

test("the right mouse button does not move the point of the map", async ({
  app,
  page,
}) => {
  await show(app, "junction");
  const { map, point } = await openMap(app);
  const box = await boxOf(map);
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.up({ button: "right" });
  await expect(point).toHaveAttribute("aria-valuetext", /^Spannung U 0 V/);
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

test("arrow keys move the point by a fiftieth of an axis; from none one step leads to the smallest value and back", async ({
  app,
}) => {
  await show(app, "crystal", { ND: 0, NA: 0 });
  const { point } = await openMap(app);
  await app.pick("Achsen", "NA über ND");
  const says = (text: string) =>
    expect(point).toHaveAttribute("aria-valuetext", text);
  await says("Donatoren ND ohne, Akzeptoren NA ohne");
  await point.press("ArrowRight");
  await says("Donatoren ND 10¹³ cm⁻³, Akzeptoren NA ohne");
  await point.press("ArrowUp");
  await says("Donatoren ND 10¹³ cm⁻³, Akzeptoren NA 10¹³ cm⁻³");
  await point.press("ArrowRight");
  await says("Donatoren ND 1,33·10¹³ cm⁻³, Akzeptoren NA 10¹³ cm⁻³");
  await point.press("ArrowLeft");
  await point.press("ArrowLeft");
  await says("Donatoren ND ohne, Akzeptoren NA 10¹³ cm⁻³");
  await point.press("Alt+ArrowRight");
  await says("Donatoren ND ohne, Akzeptoren NA 10¹³ cm⁻³");
});

test("the pictures follow the colour scheme while the app is open", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await show(app, "junction");
  const colours = async () => {
    const image = await seen(app.device);
    return [
      along(image, await token(page, "kind-pr"), [14, 3], [100, 3]),
      column(
        await seen(app.lens),
        await token(page, "ring"),
        0.42 * image.width,
        30,
      ),
    ];
  };
  for (const scheme of ["light", "dark", "light"] as const) {
    const before = await picture(app.lens);
    await page.emulateMedia({ colorScheme: scheme });
    if (scheme === "dark") await changesFrom(app.lens, before);
    await expect.poll(async () => (await colours())[0]).toBeGreaterThan(0.8);
    expect((await colours())[1]).toBeGreaterThan(0.35);
  }
});

test("in forced colours the pictures keep the colours that carry a meaning", async ({
  app,
  page,
}) => {
  test.skip(
    !(await page
      .emulateMedia({ forcedColors: "active", colorScheme: "dark" })
      .then(
        () =>
          page.evaluate(() => matchMedia("(forced-colors: active)").matches),
        () => false,
      )),
    "the browser cannot be told to force colours",
  );
  await show(app, "junction", { U: 0.45, light: 0.5 });
  const red = await token(page, "accent-red");
  const name = page.getByText("Solarzelle", { exact: true }).first();
  await expect(name).toBeVisible();
  // The dot before the name of the effect
  const device = await seen(app.device);
  expect(spot(device, red, 30).size).toBeGreaterThan(30);
  expect(
    along(device, await token(page, "kind-pr"), [14, 3], [100, 3]),
  ).toBeGreaterThan(0.6);
  const lamp = await seen(page.locator(".device-lamp"));
  const [r, , b] = lamp.at(lamp.width / 2, lamp.height / 2);
  expect(r - b, "the lamp is yellow").toBeGreaterThan(80);
  // The legend of a chart
  await app.pick(/^Diagramm wählen/, "Kapazitäten über U");
  const label = app.panel("Messung").getByText("C'D", { exact: true }).first();
  const row = await seen(label.locator(".."));
  const teal = await token(page, "kind-s-border");
  expect(spot(row, teal, 20).size).toBeGreaterThan(12);
  // The point of the map
  const { map } = await openMap(app);
  expect(spot(await seen(map), red, 30).size).toBeGreaterThan(80);
});

test("without motion nothing is drawn while nothing changes", async ({
  app,
  page,
}) => {
  await noteWriting(page);
  await show(app, "junction", { U: 0.45 });
  await openMap(app);
  await frames(page);
  const pictures = [
    app.device,
    app.lens,
    page.getByRole("img", { name: /^Landkarte über / }),
  ];
  const before = await Promise.all(pictures.map(timesDrawn));
  await frames(page, 40);
  expect(await Promise.all(pictures.map(timesDrawn))).toEqual(before);
});

test("texts of a picture are drawn again once their fonts are there", async ({
  app,
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/\.woff2/, async (route) => {
    await held;
    await route.continue();
  });
  // WebKit waits for the fonts before it says that the page is loaded
  await page.goto("/#sim=junction", { waitUntil: "commit" });
  await drawn(app.lens);
  const before = await picture(app.lens);
  release();
  await changesFrom(app.lens, before);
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
  ["junction", "densities", ["Densities n, p in cm⁻³"]],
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
      "Conduction band W_L in eV",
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

test("the values follow the mouse over the device, the line of the read head stays; afterwards its values are back", async ({
  app,
  page,
}) => {
  await show(app, "junction");
  const { x, y, width, height } = await boxOf(app.device);
  const lens = await boxOf(app.lens);
  await surface(page).click({ position: { x: 0.8 * width, y: 0.7 * height } });
  // Beside the line, on the side with more room
  const values = page.getByText(/^n = .* eV$/);
  const own = await values.innerText();
  const box = await boxOf(values);
  expect(box.x + box.width).toBeLessThan(lens.x + 0.8 * width - 4);
  expect(box.x + box.width).toBeGreaterThan(lens.x + 0.8 * width - 24);
  await page.mouse.move(x + 0.3 * width, y + 0.7 * height);
  await expect(values).not.toHaveText(own);
  const there = await boxOf(values);
  expect(there.x).toBeGreaterThan(lens.x + 0.3 * width + 4);
  expect(there.x).toBeLessThan(lens.x + 0.3 * width + 24);
  const image = await seen(app.lens);
  const red = await token(page, "accent-red");
  expect(column(image, red, 0.8 * image.width, 40)).toBeGreaterThan(0.6);
  expect(column(image, red, 0.3 * image.width, 40)).toBe(0);
  await page.mouse.move(0, 0);
  await expect(values).toHaveText(own);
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
  await show(app, "bipolar", { UBE: 0.3, WB: 1e-3 });
  await expect(panel.getByText(/111 Hz/).first()).toBeVisible();
  expect(await inside(/111 Hz/)).toBe(false);
});

test("the legend of a chart names its curves with a line in their colours", async ({
  app,
  page,
}) => {
  await show(app, "junction", { U: 0.45 });
  const panel = app.panel("Messung");
  await app.pick(/^Diagramm wählen/, "Kapazitäten über U");
  for (const [name, colour] of [
    ["C's", "kind-tu-border"],
    ["C'D", "kind-s-border"],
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

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("the first visit brings a p and an n crystal together, then the depletion zone grows; the next one starts with the device", async ({
    app,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    const tick = async (ms: number) => {
      for (let i = 0; i < ms; i += 20) await page.clock.runFor(20);
    };
    /** Where the p crystal ends and the n crystal begins, as shares of the width */
    const edges = async () => {
      const image = await seen(app.device);
      const [p, n] = [
        await token(page, "kind-pr"),
        await token(page, "kind-ue"),
      ];
      const near = (colour: Rgb) =>
        Array.from({ length: Math.floor(image.width) }, (_, x) => x).filter(
          (x) => [2, 3, 4].some((y) => like(image.at(x + 0.5, y), colour, 3)),
        );
      return [near(p).at(-1)! / image.width, near(n)[0]! / image.width];
    };
    await page.goto("/");
    await expect(app.device).toBeVisible();
    await tick(400);
    const [left, right] = await edges();
    expect(right! - left!, "a gap between the crystals").toBeGreaterThan(0.02);
    expect((left! + right!) / 2).toBeCloseTo(0.42, 1);
    await tick(1300);
    const met = await edges();
    expect(met[1]! - met[0]!, "they touch").toBeLessThan(0.05);
    await tick(2400);
    const grown = await edges();
    expect(grown[0]).toBeCloseTo(0.42, 2);
    expect(grown[1]).toBeCloseTo(0.54, 2);
    expect(
      await page.evaluate(() => localStorage.getItem("bandkante:intro")),
    ).toBe("true");
    await page.reload();
    await expect(app.device).toBeVisible();
    await tick(400);
    const again = await edges();
    expect(again[1]).toBeCloseTo(0.54, 2);
  });

  /** How often each canvas of device and lens is drawn from one frame to the next, in so many frames */
  const drawnIn = (page: Page, count: number) =>
    page.evaluate(async (count) => {
      const canvases = [
        ...document.querySelectorAll(".device canvas, .lens canvas"),
      ];
      const { timesDrawn } = window as unknown as {
        timesDrawn: (canvas: Element) => number;
      };
      const all: number[][] = [];
      for (let i = 0; i <= count; i++) {
        await new Promise(requestAnimationFrame);
        all.push(canvases.map(timesDrawn));
      }
      return canvases.map((canvas, k) => ({
        isNamed: canvas.role === "img",
        times: all.slice(1).map((counts, i) => counts[k]! - all[i]![k]!),
      }));
    }, count);

  test("at rest only the carriers are drawn; a dragged slider draws every picture at most once a frame", async ({
    app,
    page,
  }) => {
    await prepare({ page });
    await noteWriting(page);
    await app.open(link("junction", { U: 0.45 }));
    await drawn(app.lens);
    await frames(page);
    const atRest = await drawnIn(page, 40);
    const moving = atRest.filter(({ times }) => times.some((n) => n > 0));
    // Of five canvases: those of the carriers in the device and on the bands
    expect([atRest.length, moving.length]).toEqual([5, 2]);
    for (const { isNamed, times } of moving) {
      expect(isNamed).toBe(false);
      expect(Math.max(...times)).toBe(1);
    }

    const box = await boxOf(app.slider("Spannung"));
    const y = middle(box).y;
    await page.mouse.move(middle(box).x, y);
    await page.mouse.down();
    const [dragged] = await Promise.all([
      drawnIn(page, 40),
      (async () => {
        for (let i = 1; i <= 40; i++)
          await page.mouse.move(middle(box).x + (i % 20) * 2, y);
      })(),
    ]);
    await page.mouse.up();
    for (const { times } of dragged) {
      expect(Math.max(...times)).toBe(1);
      expect(times.filter((n) => n > 0).length).toBeGreaterThan(5);
    }
  });

  test("while stored charge runs out the measurement draws the current over the time", async ({
    app,
    page,
  }) => {
    await show(app, "junction", { U: 0.6 });
    const chart = page.getByRole("img", { name: "Strom über der Zeit" });
    await expect(chart).toHaveCount(0);
    await app.press(app.button("Pause"));
    await app.type("Spannung", "-5");
    await expect(chart).toBeVisible();
    await expect(
      app.panel("Messung").getByText("Zeit t in µs", { exact: true }),
    ).toBeVisible();
    await expect(
      app.panel("Messung").getByText("ts", { exact: true }),
    ).toBeVisible();
  });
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
