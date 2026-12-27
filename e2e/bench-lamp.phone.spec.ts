import { expect, test, WITHOUT_MOTION } from "./app";
import { boxOf, drag, middle } from "./bench";

test.use(WITHOUT_MOTION);

test("the lamp at the end of the device is taken hold of where it is drawn", async ({
  app,
  page,
}) => {
  await app.open("#sim=crystal&ND=1e16&light=0.3&lamp=0");
  const lamp = page.getByRole("img", { name: "Lampe seitlich ziehen" });
  const at = async () => middle(await boxOf(lamp)).x;
  const before = await at();
  await drag(page, lamp, 100);
  await expect
    .poll(async () => (await at()) - before, "px that the lamp has moved")
    .toBeGreaterThan(80);
});
