import { expect, test, WITHOUT_MOTION } from "./app";
import { link } from "./transistors";

test.use(WITHOUT_MOTION);

const bipolar = (given = {}, lens?: string) => link("bipolar", given, lens);

test("the corner of the lens says what is not drawn as it is", async ({
  app,
  page,
}) => {
  const hint = (text: string) =>
    expect(page.getByText(text, { exact: true })).toBeVisible();
  await app.open(bipolar());
  await hint("RLZ gedehnt");
  await app.pickLens("Dichten");
  await hint("Nebenströme übertrieben");
  await app.pickLens("Ströme");
  await hint("Nebenströme übertrieben");
  await app.pickLens("Feld und Ladung");
  await hint("RLZ gedehnt");
  // more than 5 % recombine: nothing is exaggerated
  await app.open(bipolar({ WB: 20e-4, tau0: 1e-8 }, "currents"));
  await hint("RLZ gedehnt");
  await app.open(bipolar({ UBE: 0, UCE: -0.65 }, "currents"));
  await hint("invers: Kollektor injiziert");
});
