import { expect, test, WITHOUT_MOTION } from "./app";
import { junction } from "./junction";

test.use(WITHOUT_MOTION);

for (const [width, height] of [
  [360, 640],
  [768, 1024],
  [1024, 768],
  [1920, 1080],
])
  test(`${width} × ${height}: widths, wavelength and name of the effect are whole and apart`, async ({
    page,
    app,
  }) => {
    await page.setViewportSize({ width, height });
    // The zone fills most of the thin n region: its width needs the room
    await app.open(
      junction("material=GaAs", "ND=1e16", "Wp=1e-4", "Wn=1e-4", "U=1.3"),
    );
    const boxes = [];
    for (const part of [
      app.button(/^λ = /),
      app.button(/^Weite des p-Gebiets: /),
      app.button(/^w = /),
      app.button(/^Weite des n-Gebiets: /),
      page.getByText("Starke Injektion", { exact: true }).first(),
    ]) {
      await expect(part).toBeInViewport({ ratio: 1 });
      boxes.push((await part.boundingBox())!);
    }
    for (const [index, a] of boxes.entries())
      for (const b of boxes.slice(index + 1))
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
          "nothing covers another",
        ).toBe(true);
  });
