import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import { readAt, surface } from "./bench";
import { effectName, height, open, share } from "./crystal";

test.use(WITHOUT_MOTION);

test("the crystal starts as n-type silicon at room temperature, without voltage and light", async ({
  app,
}) => {
  await app.open();
  await app.simulation("Halbleiter");
  await app.effect(effectName("exhaustion"));
  await expect(app.computed("Leitfähigkeit")).toHaveText("1,84 S/cm");
  await expect(app.computed("Stromdichte")).toHaveText("0 A/cm²");
  await expect(app.value("Spannung")).toHaveText("0 V");
  await expect(app.value("Länge des Stabs")).toHaveText("300 µm");
  await app.setup(async () => {
    await expect(app.button(/^Si Material/)).toBeVisible();
    await expect(app.value("Donatoren")).toHaveText("10¹⁶ cm⁻³");
    await expect(app.value("Akzeptoren")).toHaveText("ohne");
    await expect(app.value("Licht")).toHaveText("0 %");
    await expect(app.value("Temperatur")).toHaveText("300 K");
    await expect(app.button(/^10,0 µs Lebensdauer/)).toBeVisible();
  });
});

test("the current follows the voltage in both directions, the conductivity does not", async ({
  app,
}) => {
  await open(app);
  await app.type("Spannung", "2");
  await app.effect(effectName("ohm"));
  await expect(app.computed("Stromdichte")).toHaveText("123 A/cm²");
  await app.type("Spannung", "-2");
  await expect(app.computed("Stromdichte")).toHaveText("−123 A/cm²");
  await expect(app.computed("Leitfähigkeit")).toHaveText("1,84 S/cm");
});

test("light raises the conductivity, but not with photons below the band gap", async ({
  app,
}) => {
  await open(app, { light: 0.3, hnu: 1.13 });
  await app.effect(effectName("strongInjection"));
  await expect(app.computed("Leitfähigkeit")).toHaveText("2,57 S/cm");
  await open(app, { light: 0.3, hnu: 1.11 });
  await app.effect(effectName("photonWeak"));
  await expect(app.computed("Leitfähigkeit")).toHaveText("1,84 S/cm");
});

test("the measurement lists n, p and n_i, each behind its formula", async ({
  app,
}) => {
  await open(app);
  const panel = await measurement(app);
  const row = (name: string) =>
    panel.getByRole("button", { name: new RegExp(`^${name}: `) });
  await expect(row("Elektronendichte")).toHaveText("9,97·10¹⁵ cm⁻³");
  await expect(row("Löcherdichte")).toHaveText("22 600 cm⁻³");
  await expect(row("Eigenleitungsdichte")).toHaveText("1,5·10¹⁰ cm⁻³");
});

test("320 × 568: the lines of a formula that wraps keep a distance", async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(app);
  await app.press(app.button("Messung"));
  await page
    .getByRole("definition")
    .getByRole("button", { name: /^Elektronendichte/ })
    .click();
  const parts = page
    .getByRole("dialog")
    .locator(".katex-html")
    .first()
    .locator(".katex-base");
  await expect(parts.last()).toBeVisible();
  const boxes = await parts.evaluateAll((all) =>
    all.map((one) => one.getBoundingClientRect().toJSON()),
  );
  for (const [i, box] of boxes.entries()) {
    const line = boxes.slice(0, i);
    if (!line.length || box.left > line.at(-1)!.left) continue;
    const bottom = Math.max(...line.map((one) => one.bottom));
    expect(box.top - bottom).toBeGreaterThanOrEqual(4);
  }
});

test("under light the listed densities are named what they are, those of equilibrium", async ({
  app,
}) => {
  await open(app, { light: 0.3, tau0: 1e-6 });
  const panel = await measurement(app);
  const row = (name: string) =>
    panel.getByRole("button", { name: new RegExp(`^${name}: `) });
  await expect(row("Elektronendichte im Gleichgewicht")).toHaveText(
    "9,97·10¹⁵ cm⁻³",
  );
  await expect(row("Löcherdichte im Gleichgewicht")).toHaveText("22 600 cm⁻³");
  await expect(row("Elektronendichte")).toHaveCount(0);
});

test("cold binds the carriers to their impurities, heat makes the doping irrelevant", async ({
  app,
}) => {
  await open(app);
  for (const [T, effect] of [
    ["50", "freezeout"],
    ["200", "exhaustion"],
    ["800", "intrinsic"],
  ] as const) {
    await app.setup(() => app.type("Temperatur", T));
    await app.effect(effectName(effect));
  }
});

test("SiO₂ holds no carriers and conducts nothing, whatever acts on it", async ({
  app,
}) => {
  await open(app, { material: "SiO2", ND: 1e18, U: 20, light: 1, hnu: 3.5 });
  await app.effect(effectName("insulator"));
  await expect(app.computed("Leitfähigkeit")).toHaveText("0 S/cm");
  await expect(app.computed("Stromdichte")).toHaveText("0 A/cm²");
  await readAt(app, 0.7);
  await expect(
    app.page.getByText("n = 0 cm⁻³ · p = 0 cm⁻³ · E = 667 V/cm"),
  ).toBeVisible();
});

test("the lenses show bands and densities", async ({ app, page }) => {
  await open(app);
  await expect(
    page.getByRole("tablist", { name: "Linse" }).getByRole("tab"),
  ).toHaveText(["Bänder", "Dichten"]);
});

test("the bands rise towards the pole with less potential", async ({ app }) => {
  for (const [U, sign] of [
    [2, 1],
    [-2, -1],
  ] as const) {
    await open(app, { U });
    await expect
      .poll(async () =>
        Math.sign(
          (await height(app.lens, "foreground", 0.8)) -
            (await height(app.lens, "foreground", 0.45)),
        ),
      )
      .toBe(sign);
  }
});

test("under the lamp the minorities rise most, and evenly less to both sides", async ({
  app,
}) => {
  await open(app, { light: 0.3, tau0: 1e-7 }, "densities");
  const holes = (u: number) => height(app.lens, "kind-pr-border", u);
  await expect
    .poll(async () => (await holes(0.5)) - (await holes(0.2)))
    .toBeGreaterThan(0.1);
  expect((await holes(0.3)) - (await holes(0.15))).toBeGreaterThan(0.1);
  expect(Math.abs((await holes(0.2)) - (await holes(0.8)))).toBeLessThan(0.02);
});

test("a voltage drags the excess the way of the minorities: holes along the field, electrons against it", async ({
  app,
}) => {
  for (const [name, given, line, sign] of [
    ["n", { U: 10 }, "kind-pr-border", 1],
    ["n, reversed", { U: -10 }, "kind-pr-border", -1],
    ["p", { ND: 0, NA: 1e16, U: 10 }, "kind-ue-border", -1],
  ] as const) {
    await open(app, { light: 0.1, tau0: 1e-7, ...given }, "densities");
    await expect
      .poll(
        async () =>
          sign *
          ((await height(app.lens, line, 0.75)) -
            (await height(app.lens, line, 0.25))),
        name,
      )
      .toBeGreaterThan(0.1);
  }
});

test("the crystal has the colour of its majorities, and none where both dopings cancel", async ({
  app,
}) => {
  for (const [given, token] of [
    [{}, "kind-ue"],
    [{ ND: 1e15, NA: 1e16 }, "kind-pr"],
    [{ NA: 1e16 }, "muted"],
    [{ ND: 0 }, "muted"],
    [{ material: "SiO2" }, "muted"],
  ] as const) {
    await open(app, given);
    await expect
      .poll(() => share(app.device, token), JSON.stringify(given))
      .toBeGreaterThan(0.4);
  }
});

test("the lamp hangs over a lit crystal, Shift and the arrows move it from end to end", async ({
  app,
  page,
}) => {
  const lamp = page.getByRole("img", { name: "Lampe seitlich ziehen" });
  await open(app);
  await expect(lamp).toBeHidden();
  await open(app, { light: 0.3, lamp: 0.95 });
  const place = async () => {
    const [box, around] = [
      (await lamp.boundingBox())!,
      (await surface(app.page).boundingBox())!,
    ];
    return (box.x + box.width / 2 - around.x) / around.width;
  };
  expect(await place()).toBeGreaterThan(0.9);
  await surface(app.page).focus();
  for (let i = 0; i < 45; i++) await page.keyboard.press("Shift+ArrowLeft");
  await expect.poll(place).toBeCloseTo(0.5, 2);
  await expect(page).toHaveURL(/lamp=0\.(5|50{9}\d*|49{9}\d*)&/);
});

test("the read head gives n, p, E and what the lens shows there", async ({
  app,
  page,
}) => {
  await open(app, { U: 5 });
  await readAt(app, 0.7);
  await expect(
    page.getByText(
      "n = 9,97·10¹⁵ cm⁻³ · p = 22 600 cm⁻³ · E = 167 V/cm · WL − WF = 0,226 eV",
    ),
  ).toBeVisible();

  // Between lamp and contact the holes diffuse with the electrons: the electrons' current runs towards the lamp
  await open(app, { light: 0.3, tau0: 1e-6 }, "densities");
  await readAt(app, 0.3);
  await expect(page.getByText(/jn,diff\s=\s0,\d+\sA\/cm²$/)).toBeVisible();
  await readAt(app, 0.7);
  await expect(page.getByText(/jn,diff\s=\s−0,\d+\sA\/cm²$/)).toBeVisible();

  await open(app, { light: 0.3, tau0: 1e-6 });
  await readAt(app, 0.5);
  await expect(page.getByText(/WL\s−\sWFn\s=\s0,\d+\seV$/)).toBeVisible();
});

test("marks on the thermometer lead to the end of freeze-out and to intrinsic conduction", async ({
  app,
}) => {
  await open(app);
  await app.setup(async () => {
    await app.press(app.button("Ende des Ausfrierens: Regler dorthin setzen"));
    await expect(app.value("Temperatur")).toHaveText("115 K");
  });
  await app.effect(effectName("exhaustion"));
  await app.setup(async () => {
    await app.press(
      app.button("Beginn der Eigenleitung: Regler dorthin setzen"),
    );
    await expect(app.value("Temperatur")).toHaveText("645 K");
  });
  await app.effect(effectName("intrinsic"));
});

test("the light's note calls the insulator SiO₂ no semiconductor (p. 28)", async ({
  app,
  page,
}) => {
  await open(app, { material: "SiO2", light: 0.5 });
  await app.setup(async () => {
    await app.press(app.button("Licht, Photonenenergie"));
    const popup = page.getByRole("dialog", { name: "Photonenenergie" });
    await expect(popup).toBeVisible();
    await expect(popup).not.toContainText("Halbleiter");
  });
});
