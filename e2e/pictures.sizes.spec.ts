import { expect, picture, test, WITHOUT_MOTION, App } from "./app";
import { boxOf } from "./bench";
import {
  clashes,
  column,
  link,
  noteWriting,
  openMap,
  seen,
  token,
  written,
} from "./pictures";

test.use(WITHOUT_MOTION);

// The old version measured its layout in rounds, which the browsers report.
if (process.env.OLD)
  test.beforeEach(({ page }) =>
    page.addInitScript(() =>
      window.addEventListener("error", (event) => {
        if (event.message.includes("ResizeObserver loop"))
          event.preventDefault();
      }),
    ),
  );

for (const deviceScaleFactor of [1, 2, 2.625])
  test.describe(() => {
    test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor });
    test(`${deviceScaleFactor} pixels to one CSS px: every picture has one point for each of them`, async ({
      page,
      app,
    }) => {
      await app.open("#sim=junction");
      const { map } = await openMap(app);
      for (const canvas of [app.device, app.lens, map]) {
        const size = await canvas.evaluate((element) => {
          const { width, height, clientWidth, clientHeight } =
            element as HTMLCanvasElement;
          return { width, height, clientWidth, clientHeight };
        });
        expect(size.width).toBe(
          Math.round(size.clientWidth * deviceScaleFactor),
        );
        expect(size.height).toBe(
          Math.round(size.clientHeight * deviceScaleFactor),
        );
      }
      // Sharp: the edge of the depletion zone is one line of full colour, not two pale ones.
      const image = await seen(app.lens);
      expect(
        column(image, await token(page, "ring"), 0.42 * image.width, 12),
      ).toBeGreaterThan(0.35);
    });
  });

test("a window that grows gets a picture of the new size, its edges at the same share of the width", async ({
  page,
  app,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await app.open("#sim=junction");
  const before = await boxOf(app.device);
  const ring = await token(page, "ring");
  const edge = async () => {
    const image = await seen(app.lens);
    return column(image, ring, 0.42 * image.width, 30);
  };
  await expect.poll(edge).toBeGreaterThan(0.35);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect
    .poll(async () => (await boxOf(app.device)).width)
    .toBeGreaterThan(before.width + 100);
  await expect.poll(edge).toBeGreaterThan(0.35);
  const { shown, points } = await app.device.evaluate((element) => ({
    shown: element.clientWidth * devicePixelRatio,
    points: (element as HTMLCanvasElement).width,
  }));
  expect(points).toBe(Math.round(shown));
});

const LENSES = {
  crystal: ["bands", "densities"],
  junction: ["bands", "field", "densities"],
  bipolar: ["bands", "field", "densities", "currents"],
  mosfet: ["cross", "along"],
};
const PHONE = { hasTouch: true, isMobile: true };

for (const { width, height, ...device } of [
  { width: 360, height: 640, ...PHONE },
  { width: 667, height: 331, ...PHONE },
  { width: 844, height: 390, ...PHONE },
  { width: 820, height: 1180, ...PHONE },
  { width: 1024, height: 600 },
  { width: 1920, height: 1080 },
])
  test.describe(() => {
    test.use({ viewport: { width, height }, ...device });
    test(`${width} × ${height}: no text of any lens lies on another or leaves its picture`, async ({
      page,
    }) => {
      test.fail(
        !!process.env.OLD && [331, 600, 640].includes(height),
        "in a low picture ① lay on the title, powers of ten on each other",
      );
      const app = new App(page, "isMobile" in device);
      await noteWriting(page);
      const found: string[] = [];
      for (const [sim, lenses] of Object.entries(LENSES))
        for (const lens of lenses)
          for (const given of sim === "junction"
            ? [{}, { U: -5 }, { material: "GaN", U: -8 }]
            : [{}]) {
            await page.goto("about:blank");
            await app.open(link(sim, { ...given, lens }));
            await expect.poll(() => picture(app.lens)).not.toBe(0);
            const box = await boxOf(app.lens);
            for (const clash of clashes(
              await written(app.lens),
              box.width,
              box.height,
            ))
              found.push(`${sim}, ${lens}, ${JSON.stringify(given)}: ${clash}`);
          }
      expect(found).toEqual([]);
    });
  });
