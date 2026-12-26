import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./app";
import { shadowList } from "./app-parts";
import { boxOf, openAnew } from "./bench";

// Colours of the system in place of those of the page: grounds and shadows are gone, transparent borders show.
test.use({
  contextOptions: { reducedMotion: "reduce", forcedColors: "active" },
});

type Pixels = number[][];

/** What the screen shows of it, with some px around it */
async function pixelsOf(one: Locator, around = 0): Promise<Pixels> {
  const { x, y, width, height } = await boxOf(one);
  const picture = await one.page().screenshot({
    clip: {
      x: Math.round(x) - around,
      y: Math.round(y) - around,
      width: Math.round(width) + 2 * around,
      height: Math.round(height) + 2 * around,
    },
  });
  return one.page().evaluate(async (bytes) => {
    const { width, height, ...image } = await createImageBitmap(
      new Blob([Uint8Array.from(atob(bytes), (one) => one.charCodeAt(0))]),
    ).then((image) => ({ image, width: image.width, height: image.height }));
    const context = new OffscreenCanvas(width, height).getContext("2d")!;
    context.drawImage(image.image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    return Array.from({ length: width * height }, (_, i) => [
      ...data.slice(4 * i, 4 * i + 3),
    ]);
  }, picture.toString("base64"));
}

const isColoured = (pixel: number[]) =>
  Math.max(...pixel) - Math.min(...pixel) > 80;
const isInk = (pixel: number[]) => Math.max(...pixel) < 100;
const share = (pixels: Pixels, holds: (pixel: number[]) => boolean) =>
  pixels.filter(holds).length / pixels.length;

/** How many pixels `change` alters around it */
async function changedBy(
  one: Locator,
  change: () => Promise<void>,
  around = 0,
) {
  const before = await pixelsOf(one, around);
  await change();
  await one.page().mouse.move(0, 0);
  const after = await pixelsOf(one, around);
  return after.filter((pixel, i) =>
    pixel.some((part, k) => Math.abs(part - before[i][k]) > 40),
  ).length;
}
const MANY = 20;

const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement).blur());

const press = (target: Locator) => async () => {
  await target.click();
  await blur(target.page());
};

test("a switch that is on looks different", async ({ app, page }) => {
  await app.open();
  await app.button(/^Geschwindigkeit: /).click();
  const automatic = page.getByRole("switch");
  expect(await changedBy(automatic, press(automatic))).toBeGreaterThan(MANY);
});

test("a picked tab and a pressed button look different", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  for (const [one, target] of [
    [tab("Bänder"), tab("Dichten")],
    [tab("pn-Übergang"), tab("MOSFET")],
    [app.button("Messung"), app.button("Messung")],
  ])
    expect
      .soft(await changedBy(one, press(target)), String(one))
      .toBeGreaterThan(MANY);
});

test("the focus shows at sliders, handles and the point of the map", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.45");
  await app.button("Pause").click();
  const map = await app.openPanel("Landkarte der Effekte");
  for (const one of [
    app.slider("Spannung"),
    app.slider("Temperatur"),
    app.slider("Weite des n-Gebiets ziehen"),
    map.getByRole("slider"),
  ]) {
    await page.keyboard.press("Tab");
    await blur(page);
    expect(
      await changedBy(one, () => one.focus(), 6),
      String(one),
    ).toBeGreaterThan(MANY);
  }
});

test("tracks with their marks, the thermometer and handles are there", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.45");
  for (const one of [
    app.slider("Spannung"),
    app.slider("Temperatur"),
    app.button("Beginn der starken Injektion: Regler dorthin setzen"),
    app.slider("Weite des p-Gebiets ziehen"),
  ])
    expect(share(await pixelsOf(one), isInk), String(one)).toBeGreaterThan(
      0.02,
    );
});

test("where a colour says something it stays", async ({ app, page }) => {
  await app.open("#sim=mosfet&UDS=1&UGS=1");
  await app.button("Schatten").click();
  await app.type("Gate", "0,9");
  await app.button("Schatten").click();
  const expectColour = async (one: Locator, around = 0) =>
    expect(
      share(await pixelsOf(one, around), isColoured),
      String(one),
    ).toBeGreaterThan(0.005);
  await expectColour(app.button("Schatten verwalten"));
  await expectColour(page.getByText("Substrat", { exact: true }).first(), 16);
  const measurement = app.panel("Messung");
  await expectColour(measurement.getByRole("listitem").first());
  await expectColour(measurement.getByText("Sättigung", { exact: true }), 16);
  await expectColour(
    (await app.openPanel("Landkarte der Effekte")).getByRole("slider"),
  );
  const list = await shadowList(app);
  await list
    .getByRole("button", { name: /^Farbe ändern/ })
    .first()
    .click();
  for (const name of ["Türkis", "Orange"])
    await expectColour(list.getByRole("button", { name, exact: true }));
});

test("the lines below the device that span its regions are there", async ({
  app,
  page,
}) => {
  for (const simulation of ["crystal", "junction", "bipolar", "mosfet"]) {
    await openAnew(app, `#sim=${simulation}`);
    const row = page.locator(".bench-dimensions");
    // Its values stand below them.
    const { width } = await boxOf(row);
    const lines = (await pixelsOf(row)).slice(0, 8 * Math.round(width));
    expect(share(lines, isInk), simulation).toBeGreaterThan(0.05);
  }
});

for (const [sim, name] of [
  ["bipolar", "Weite der Basis ziehen"],
  ["mosfet", "Kanallänge ziehen"],
])
  test(`${sim}: the handle of the main width is seen on the device`, async ({
    app,
  }) => {
    await app.open(`#sim=${sim}`);
    const [bar, ground] = await app
      .slider(name)
      .locator("css=*")
      .first()
      .evaluate((bar) =>
        [bar, document.body].map(
          (one) => getComputedStyle(one).backgroundColor,
        ),
      );
    expect(bar).not.toBe(ground);
  });
