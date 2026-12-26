import { changesFrom, expect, picture, test, WITHOUT_MOTION } from "./app";
import { BENCHES, boxOf, middle, percent } from "./bench";

test.use(WITHOUT_MOTION);

test("a slider tells its place in percent and its value with the unit", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.5");
  const slider = app.slider("Spannung");
  await expect(slider).toHaveAttribute("aria-valuemin", "0");
  await expect(slider).toHaveAttribute("aria-valuemax", "100");
  await expect(slider).toHaveAttribute("aria-valuetext", "500 mV");
  expect(await percent(slider)).toBeGreaterThan(50);
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "−16,0 V");
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "100");
});

test("plus stands where the voltage is positive, at the collector on the right", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar&UBE=0.6&UCE=5");
  const [BE, CE] = [
    app.slider("Basis–Emitter"),
    app.slider("Kollektor–Emitter"),
  ];
  // The signs stand beside the tracks: left of the first, between the two, right of the second.
  const order = async () => {
    const [be, ce] = [await boxOf(BE), await boxOf(CE)];
    const signs = page.getByText(/^[+−]$/);
    const near = await Promise.all(
      (await signs.all()).map(async (sign) => ({
        text: await sign.innerText(),
        ...middle(await boxOf(sign)),
      })),
    );
    const row = near
      .filter(({ y }) => Math.abs(y - middle(be).y) < 30)
      .sort((a, b) => a.x - b.x);
    expect(row).toHaveLength(4);
    expect(row[0].x).toBeLessThan(be.x);
    expect(row[1].x).toBeGreaterThan(be.x + be.width);
    expect(row[2].x).toBeLessThan(ce.x);
    expect(row[3].x).toBeGreaterThan(ce.x + ce.width);
    return row.map(({ text }) => text).join("");
  };
  expect(await order()).toBe("+−−+");
  await app.type("Kollektor–Emitter", "-1");
  expect(await order()).toBe("+−+−");
  await app.type("Basis–Emitter", "-1");
  expect(await order()).toBe("−++−");
});

for (const { sim, widths } of BENCHES)
  test(`${sim}: every handle is a slider of its width, with the keys of a slider`, async ({
    app,
  }) => {
    await app.open(`#sim=${sim}`);
    for (const name of widths) {
      const [handle, value] = [app.slider(`${name} ziehen`), app.value(name)];
      const text = await value.innerText();
      await expect(handle).toHaveAttribute("aria-valuetext", text);
      const before = await percent(handle);
      await handle.press("PageDown");
      await expect.poll(() => percent(handle)).toBe(before - 10);
      await handle.press("PageUp");
      await expect(value).toHaveText(text);
    }
  });

test("the type is switched by its tile, and the regions take the other colour", async ({
  app,
}) => {
  await app.open("#sim=bipolar");
  const before = await picture(app.device);
  await app.setup(async () => {
    await app.press(app.button("Typ: npn"));
    await expect(app.button("Typ: pnp")).toBeFocused();
  });
  await changesFrom(app.device, before);
  await expect(app.value("Basis–Emitter")).toHaveText("−650 mV");
  await app.setup(async () => {
    await app.press(app.button("Typ: pnp"));
    await expect(app.button("Typ: npn")).toBeVisible();
  });
  await expect(app.value("Basis–Emitter")).toHaveText("650 mV");
});

test("the shadow button stays in reach where there is one already, and says so", async ({
  app,
  page,
}) => {
  await app.open();
  const add = app.button("Schatten");
  await app.press(add);
  await expect(add).toHaveAttribute("aria-disabled", "true");
  // Playwright waits for what is greyed out, a person does not.
  await add.click({ force: true });
  await expect(
    page.getByRole("listitem").filter({
      hasText: "Einen Schatten mit diesen Einstellungen gibt es schon.",
    }),
  ).toBeVisible();
  await app.slider("Spannung").press("ArrowUp");
  await expect(add).not.toHaveAttribute("aria-disabled", "true");
});

test("link and reset say what they did", async ({ app, page }) => {
  await app.open("#sim=junction&U=0.5");
  await app.setup(async () => {
    await app.press(app.button("Auf den Ausgangszustand zurücksetzen"));
  });
  await expect(app.value("Spannung")).toHaveText("0 V");
  await expect(page).toHaveURL(/sim=junction/);
});
