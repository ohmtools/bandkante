import { expect, test, WITHOUT_MOTION } from "./app";

test.use(WITHOUT_MOTION);

test("a picture whose canvas the browser had taken away is drawn again when it is back", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.3");
  const inked = () =>
    app.lens.evaluate((one: HTMLCanvasElement) => {
      const { width, height } = one;
      // A copy: Chromium warns if the picture itself is read twice.
      const copy = new OffscreenCanvas(width, height).getContext("2d", {
        willReadFrequently: true,
      })!;
      copy.drawImage(one, 0, 0);
      return copy.getImageData(0, 0, width, height).data.some(Boolean);
    });
  await expect.poll(inked).toBe(true);
  // What a browser does that has lost the memory of its canvases: they come back empty.
  await app.lens.evaluate((one: HTMLCanvasElement) => {
    one.dispatchEvent(new Event("contextlost", { cancelable: true }));
    one.getContext("2d")!.reset();
    one.dispatchEvent(new Event("contextrestored"));
  });
  await expect.poll(inked).toBe(true);
});
