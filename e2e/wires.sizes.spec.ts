import { expect, test, WITHOUT_MOTION } from "./app";
import { boxOf, middle, openAnew } from "./bench";

test.use(WITHOUT_MOTION);

for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
  [2560, 1300],
] as const)
  test(`${width} × ${height}: from the first picture on the wires end in the middle of the device, and none is cut off`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    for (const sim of ["junction", "bipolar", "mosfet"]) {
      await openAnew(app, `#sim=${sim}`);
      const device = await boxOf(app.device);
      const { bottom, ways } = await page
        .locator(".wires")
        .evaluate((wires) => {
          const { left, top, bottom } = wires.getBoundingClientRect();
          const ways = [...wires.querySelectorAll("polyline")].map((line) =>
            [...line.points].map(({ x, y }) => ({ x: left + x, y: top + y })),
          );
          return { bottom, ways };
        });
      const isAtSide = ({ x, y }: { x: number; y: number }) =>
        y < device.y + device.height &&
        [device.x, device.x + device.width].some((at) => Math.abs(x - at) < 2);
      const ends = ways
        .flatMap((way) => [way[0]!, way.at(-1)!])
        .filter(isAtSide);
      const sides = new Set(ends.map(({ x }) => x < middle(device).x));
      expect(sides.size, sim).toBe(2);
      for (const { y } of ends)
        expect(Math.abs(y - middle(device).y), sim).toBeLessThan(1);
      for (const { y } of ways.flat()) expect(y, sim).toBeLessThan(bottom);
    }
  });
