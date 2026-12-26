import type { Page } from "@playwright/test";
import {
  changesFrom,
  drawn,
  expect,
  frames,
  picture,
  test,
  WITHOUT_MOTION,
} from "./app";
import { boxOf, middle, surface } from "./bench";
import {
  along,
  clashes,
  column,
  like,
  link,
  mapOf,
  noteWriting,
  openMap,
  type Rgb,
  seen,
  show,
  spot,
  timesDrawn,
  token,
  writtenIn,
} from "./pictures";
import { prepare } from "./time";

test.use(WITHOUT_MOTION);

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

test("arrow keys move the point by a fiftieth of an axis; from none one step leads to the smallest value and back", async ({
  app,
}) => {
  await show(app, "crystal", { ND: 0, NA: 0 });
  const { point } = await openMap(app);
  await app.pick(/^Achsen: /, "NA über ND");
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
  const label = app.panel("Messung").getByText("C′D", { exact: true }).first();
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
    await tick(540);
    const met = await edges();
    expect(met[1]! - met[0]!, "they touch").toBeLessThan(0.05);
    await tick(1300);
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
