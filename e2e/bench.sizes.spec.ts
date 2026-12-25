import { drawn, expect, picture, test, WITHOUT_MOTION, type App } from "./app";
import {
  apart,
  BENCHES,
  boxOf,
  expectApart,
  middle,
  openAnew,
  steps,
  surface,
  touchables,
  withoutOldNoise,
} from "./bench";

test.use(WITHOUT_MOTION);
test.beforeEach(withoutOldNoise);

const OLD = !!process.env.OLD;

const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 834, height: 1194 },
  { width: 1194, height: 834 },
  { width: 1194, height: 667 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const PHONE = { width: 390, height: 844 };
const PHONE_TURNED = { width: 844, height: 390 };
const TABLET = { width: 834, height: 1194 };
const TABLET_TURNED = { width: 1194, height: 834 };
const MINI = { width: 744, height: 1133 };
/** With the bars of the browser */
const MINI_TURNED = { width: 1133, height: 577 };

const openAt = async (
  app: App,
  size: { width: number; height: number },
  sim: string,
) => {
  await app.page.setViewportSize(size);
  await openAnew(app, `#sim=${sim}`);
};

for (const size of SIZES)
  test(`${size.width} × ${size.height}: everything is wholly there, nothing lies on another, the pictures are high enough`, async ({
    app,
    page,
  }) => {
    for (const { sim, sources, widths, badges } of BENCHES) {
      await openAt(app, size, sim);
      await drawn(app.lens);
      const all = await touchables(page);
      expectApart(all);
      for (const { name, x, y, width, height } of all) {
        expect(x, name).toBeGreaterThanOrEqual(0);
        expect(y, name).toBeGreaterThanOrEqual(0);
        expect(x + width, name).toBeLessThanOrEqual(size.width);
        expect(y + height, name).toBeLessThanOrEqual(size.height);
      }
      for (const name of [...sources, ...widths])
        await expect(app.value(name)).toBeInViewport({ ratio: 1 });
      for (const name of badges)
        await expect(app.computed(name)).toBeInViewport({ ratio: 1 });
      const [device, lens] = [await boxOf(app.device), await boxOf(app.lens)];
      expect(device.height).toBeGreaterThanOrEqual(94);
      expect(lens.height).toBeGreaterThanOrEqual(94);
      expect(Math.abs(device.width - lens.width)).toBeLessThanOrEqual(2);
      expect(apart(device, lens)).toBe(true);
    }
  });

test("wide: thermometer, tiles and links on the left, dopings above the device, sources below the lens", async ({
  app,
}) => {
  for (const size of [TABLET_TURNED, { width: 1440, height: 900 }]) {
    await openAt(app, size, "junction");
    const [device, lens] = [await boxOf(app.device), await boxOf(app.lens)];
    const thermometer = app.slider("Temperatur");
    await expect(thermometer).toHaveAttribute("aria-orientation", "vertical");
    const heat = await boxOf(thermometer);
    expect(heat.x + heat.width).toBeLessThan(device.x);
    expect(heat.height).toBeGreaterThan(200);
    const tile = await boxOf(app.button("Si Material, Material wählen"));
    expect(tile.y).toBeGreaterThan(heat.y + heat.height);
    expect(tile.x + tile.width).toBeLessThan(device.x);
    const doping = await boxOf(app.slider("p-Gebiet"));
    expect(doping.y + doping.height).toBeLessThanOrEqual(device.y);
    expect(doping.x).toBeCloseTo(device.x, -1);
    expect(lens.y).toBeGreaterThan(device.y + device.height);
    expect(Math.abs(lens.x - device.x)).toBeLessThanOrEqual(1);
    const source = await boxOf(app.slider("Spannung"));
    expect(source.y).toBeGreaterThan(lens.y + lens.height);
    expect(middle(source).x).toBeCloseTo(middle(device).x, -1);
    const { speed } = steps(app);
    expect((await boxOf(speed)).y).toBeLessThan(57);
  }
});

test("compact: thermometer, tiles, links and time in one row, dopings below it", async ({
  app,
}) => {
  await openAt(app, TABLET, "junction");
  const thermometer = app.slider("Temperatur");
  await expect(thermometer).toHaveAttribute("aria-orientation", "horizontal");
  const row = [
    await boxOf(thermometer),
    await boxOf(app.button("Si Material, Material wählen")),
    await boxOf(app.button("Link kopieren")),
    await boxOf(app.button("Pause")),
    await boxOf(steps(app).speed),
  ];
  expect(row.map(({ x }) => x)).toEqual(
    row.map(({ x }) => x).sort((a, b) => a - b),
  );
  for (const one of row)
    expect(Math.abs(middle(one).y - middle(row[1]).y)).toBeLessThan(20);
  const doping = await boxOf(app.slider("n-Gebiet"));
  expect(doping.y).toBeGreaterThan(row[1].y + row[1].height);
  expect(doping.y).toBeLessThan((await boxOf(app.device)).y);
});

test("narrow: device over lens over sources, each over the whole width", async ({
  app,
}) => {
  await openAt(app, PHONE, "junction");
  const [device, lens, source] = [
    await boxOf(app.device),
    await boxOf(app.lens),
    await boxOf(app.slider("Spannung")),
  ];
  for (const { x, width } of [device, lens]) {
    expect(x).toBeLessThanOrEqual(17);
    expect(width).toBeGreaterThanOrEqual(PHONE.width - 34);
  }
  expect(lens.y).toBeGreaterThan(device.y + device.height);
  expect(source.y).toBeGreaterThan(lens.y + lens.height);
  expect((await boxOf(app.button("Pause"))).y).toBeLessThan(device.y);
});

test("short: device and lens side by side, the gate between the other two sources", async ({
  app,
}) => {
  await openAt(app, PHONE_TURNED, "mosfet");
  const [device, lens] = [await boxOf(app.device), await boxOf(app.lens)];
  expect(device.x + device.width).toBeLessThan(lens.x);
  expect(device.y).toBeCloseTo(lens.y, -1);
  expect(device.width).toBeCloseTo(lens.width, -1);
  const [bulk, gate, drain] = [
    await boxOf(app.slider("Substrat–Source")),
    await boxOf(app.slider("Gate")),
    await boxOf(app.slider("Drain–Source")),
  ];
  expect(bulk.x + bulk.width).toBeLessThan(gate.x);
  expect(gate.x + gate.width).toBeLessThan(drain.x);
  expect(gate.y).toBeCloseTo(drain.y, 0);
  await expect(app.button("Aufbau")).toBeVisible();
});

const showsTime = async (app: App, sizes: typeof SIZES) => {
  for (const size of sizes) {
    await openAt(app, size, "mosfet");
    const { back, pause, forward, speed } = steps(app);
    for (const one of [back, pause, forward, speed])
      await expect(one, `${size.width} × ${size.height}`).toBeInViewport({
        ratio: 1,
      });
  }
};

test("steps, pause and speed show at every usual size", async ({ app }) => {
  await showsTime(app, SIZES);
});

test("the step buttons never give way, not in the smallest window either", async ({
  app,
}) => {
  test.fail(OLD, "the old one moves them into the popup of the speed");
  await showsTime(app, [
    { width: 320, height: 568 },
    { width: 640, height: 300 },
    { width: 1024, height: 768 },
  ]);
});

test("the time controls end where the device ends, also in a row of their own", async ({
  app,
}) => {
  for (const size of [PHONE, { width: 280, height: 653 }, TABLET]) {
    await openAt(app, size, "junction");
    const [device, speed] = [
      await boxOf(app.device),
      await boxOf(steps(app).speed),
    ];
    expect(
      Math.abs(speed.x + speed.width - device.x - device.width),
    ).toBeLessThanOrEqual(2);
  }
});

test("phone held sideways: time controls stand on the bench, so a turn does not move them to the header", async ({
  app,
}) => {
  test.fail(OLD, "the old one puts them into the header where it has room");
  await openAt(app, PHONE_TURNED, "junction");
  expect((await boxOf(app.button("Pause"))).y).toBeGreaterThan(48);
});

test("a low window scrolls the bench: pictures keep their least height, the sources stay in sight", async ({
  app,
  page,
}) => {
  test.fail(OLD, "the old one shrinks and leaves out rows instead");
  for (const size of [
    { width: 360, height: 480 },
    { width: 640, height: 300 },
    { width: 1194, height: 550 },
  ]) {
    await openAt(app, size, "bipolar");
    await expect(app.value("Kollektor–Emitter")).toBeInViewport({ ratio: 1 });
    expect((await boxOf(app.device)).height).toBeGreaterThanOrEqual(94);
    expect((await boxOf(app.lens)).height).toBeGreaterThanOrEqual(94);
    await app.computed("Kollektorstromdichte").scrollIntoViewIfNeeded();
    await expect(app.computed("Kollektorstromdichte")).toBeInViewport({
      ratio: 1,
    });
    await expect(app.value("Kollektor–Emitter")).toBeInViewport({ ratio: 1 });
    // All widths, also where there is little room
    await app.value("Weite der Basis").scrollIntoViewIfNeeded();
    await expect(app.value("Weite der Basis")).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => {
        const { scrollWidth, scrollHeight } = document.documentElement;
        return [scrollWidth - innerWidth, scrollHeight - innerHeight];
      }),
      "the page itself does not scroll",
    ).toEqual([0, 0]);
  }
});

test("turned: a field one types in stays open with its text and the focus", async ({
  app,
  page,
}) => {
  for (const [upright, turned] of [
    [PHONE, PHONE_TURNED],
    [TABLET, TABLET_TURNED],
  ]) {
    await openAt(app, upright, "junction");
    await drawn(app.device);
    for (const name of ["Spannung", "Weite des n-Gebiets"]) {
      await app.value(name).click();
      const field = page.getByRole("textbox", { name, exact: true });
      await field.fill("0,");
      await page.setViewportSize(turned);
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("0,");
      await page.setViewportSize(upright);
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("0,");
      await field.press("Escape");
    }
  }
});

test("turned: the open setup of the phone stays open, with what is typed in it", async ({
  app,
  page,
}) => {
  await openAt(app, PHONE, "junction");
  await app.button("Aufbau").click();
  await app.value("Temperatur").click();
  const field = page.getByRole("textbox", { name: "Temperatur", exact: true });
  await field.fill("35");
  for (const size of [PHONE_TURNED, PHONE]) {
    await page.setViewportSize(size);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("35");
  }
});

test("turned: the open lens menu, the shadows and the speed stay open", async ({
  app,
  page,
}) => {
  await openAt(app, PHONE, "junction");
  for (const [button, popup] of [
    [app.button("Schatten verwalten"), page.getByRole("dialog")],
    [app.button(/^Geschwindigkeit: /), page.getByRole("dialog")],
  ]) {
    await button.click();
    await expect(popup).toBeVisible();
    await page.setViewportSize(PHONE_TURNED);
    await expect(popup).toBeVisible();
    await page.setViewportSize(PHONE);
    await expect(popup).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popup).toBeHidden();
  }
});

test("turned: the focus stays on its control, also on those that move to the header", async ({
  app,
  page,
}) => {
  await openAt(app, TABLET, "bipolar");
  for (const one of [
    app.slider("Temperatur"),
    app.button("Typ: npn"),
    app.slider("Basis"),
    app.slider("Weite der Basis ziehen"),
    app.button("Schatten"),
    app.slider("Kollektor–Emitter"),
    app.button("Pause"),
    app.button("Schritt vor"),
  ]) {
    await one.focus();
    await page.setViewportSize(TABLET_TURNED);
    await expect(one).toBeFocused();
    await page.setViewportSize(TABLET);
    await expect(one).toBeFocused();
  }
});

test("turned: a control that goes behind “Aufbau” gives the focus to that button", async ({
  app,
  page,
}) => {
  await openAt(app, MINI, "junction");
  await app.slider("Temperatur").focus();
  await page.setViewportSize(MINI_TURNED);
  await expect(app.button("Aufbau")).toBeFocused();
});

test("turned: with a popup of the setup open, the setup opens behind its button, and the popup of the way back stays", async ({
  app,
  page,
}) => {
  await openAt(app, MINI, "junction");
  await app.button("Licht, Photonenenergie").click();
  const photon = app.slider("Photonenenergie");
  await expect(photon).toBeVisible();
  await page.setViewportSize(MINI_TURNED);
  const setup = page.getByRole("dialog", { name: "Aufbau" });
  await expect(setup).toBeVisible();
  await setup.getByRole("button", { name: "Licht, Photonenenergie" }).click();
  await expect(photon).toBeVisible();
  await page.setViewportSize(MINI);
  await expect(photon).toBeVisible();
  await expect(setup).toBeHidden();
});

test("the lens menu hands its focus to the tabs and takes it back", async ({
  app,
  page,
}) => {
  await openAt(app, PHONE, "junction");
  await app.button("Linse: Bänder").focus();
  await page.setViewportSize(TABLET);
  await expect(page.getByRole("tab", { name: "Bänder" })).toBeFocused();
  await page.setViewportSize(PHONE);
  await expect(app.button("Linse: Bänder")).toBeFocused();
});

test("a step button that goes away while it is held stops stepping", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openAt(app, TABLET, "crystal");
  await app.button("Pause").click();
  const { x, y } = middle(await boxOf(app.button("Schritt vor")));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.setViewportSize(TABLET_TURNED);
  await drawn(app.device);
  await expect(app.button("Schritt vor")).toBeVisible();
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  const still = await picture(app.device);
  await page.evaluate(
    () =>
      new Promise((done) => {
        let left = 60;
        const next = () => (left-- ? requestAnimationFrame(next) : done(null));
        next();
      }),
  );
  expect(await picture(app.device)).toBe(still);
  await page.mouse.up();
});

for (const { width, height } of SIZES)
  test(`English, ${width} × ${height}: the names fit, too`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      locale: "en-US",
      baseURL: test.info().project.use.baseURL,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    for (const { sim } of BENCHES) {
      await page.goto("about:blank");
      await page.goto(`/#sim=${sim}`);
      await drawn(page.getByRole("img", { name: /^Effect: / }));
      await expect(surface(page)).toBeVisible();
      const all = await touchables(page);
      expectApart(all);
      for (const { name, x, width: own } of all) {
        expect(x, name).toBeGreaterThanOrEqual(0);
        expect(x + own, name).toBeLessThanOrEqual(width);
      }
    }
    await context.close();
  });
