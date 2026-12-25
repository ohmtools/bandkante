import { changesFrom, expect, picture, test, WITHOUT_MOTION } from "./app";
import {
  BENCHES,
  boxOf,
  middle,
  openAnew,
  percent,
  steps,
  surface,
  withoutOldNoise,
} from "./bench";

test.use(WITHOUT_MOTION);
test.beforeEach(withoutOldNoise);

for (const bench of BENCHES)
  test(`${bench.sim}: every control is there once, under its name`, async ({
    app,
    page,
  }) => {
    await app.open(`#sim=${bench.sim}`);
    for (const name of bench.sources) {
      await expect(app.slider(name)).toHaveCount(1);
      await expect(app.value(name)).toBeInViewport({ ratio: 1 });
    }
    for (const name of bench.widths) {
      await expect(app.slider(`${name} ziehen`)).toHaveCount(1);
      await expect(app.value(name)).toBeInViewport({ ratio: 1 });
    }
    for (const name of bench.badges)
      await expect(app.computed(name)).toBeInViewport({ ratio: 1 });
    const { back, pause, forward, speed } = steps(app);
    for (const one of [back, pause, forward, speed])
      await expect(one).toBeInViewport({ ratio: 1 });
    await app.setup(async () => {
      for (const name of bench.setup) {
        await expect(app.slider(name)).toBeVisible();
        await expect(app.value(name)).toBeVisible();
      }
      for (const name of bench.tiles)
        await expect(app.button(name)).toBeVisible();
      await expect(app.button("Link kopieren")).toBeVisible();
      await expect(
        app.button("Auf den Ausgangszustand zurücksetzen"),
      ).toBeVisible();
    });
    for (const name of bench.lenses) await app.pickLens(name);
    await expect(surface(page)).toHaveCount(1);
  });

test("the value of a slider lies under the pointer, and beyond its ends it stays at them", async ({
  app,
  page,
}) => {
  await app.open();
  await app.setup(async () => {
    const [slider, value] = [app.slider("Licht"), app.value("Licht")];
    // The way of the thumb begins and ends half a thumb, 8px, inside.
    const { width, height } = await boxOf(slider);
    const at = (part: number) => ({
      x: 8 + part * (width - 16),
      y: height / 2,
    });
    const set = (part: number) =>
      app.phone
        ? slider.tap({ position: at(part) })
        : slider.click({ position: at(part) });
    await set(0.25);
    await expect.poll(() => percent(slider)).toBeGreaterThanOrEqual(24);
    expect(await percent(slider)).toBeLessThanOrEqual(26);
    await set(0.75);
    await expect.poll(() => percent(slider)).toBeGreaterThanOrEqual(74);
    expect(await percent(slider)).toBeLessThanOrEqual(76);
    if (app.phone) return;
    const box = await boxOf(slider);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 60, box.y + 40, { steps: 3 });
    await expect(value).toHaveText("100 %");
    await page.mouse.move(box.x - 60, box.y - 40, { steps: 3 });
    await expect(value).toHaveText("0 %");
    await page.mouse.up();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(value).toHaveText("0 %");
  });
});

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

test("keys with Alt, Ctrl or ⌘ do not move a slider or a handle", async ({
  app,
}) => {
  await app.open("#sim=bipolar");
  for (const [slider, value] of [
    [app.slider("Kollektor–Emitter"), app.value("Kollektor–Emitter")],
    [app.slider("Weite der Basis ziehen"), app.value("Weite der Basis")],
  ]) {
    const before = await value.innerText();
    for (const key of ["Control+ArrowUp", "Alt+PageUp", "Meta+ArrowUp"])
      await slider.press(key);
    await expect(value).toHaveText(before);
    await slider.press("ArrowDown");
    await expect(value).not.toHaveText(before);
  }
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

test("a mark sets the slider to its value and leaves an open formula open", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar");
  await app.press(app.computed("Kollektorstromdichte"));
  const formula = page.getByRole("dialog", {
    name: "Formel zu Kollektorstromdichte",
  });
  await expect(formula).toBeVisible();
  if (app.phone) return; // A drawer covers the marks.
  await app.press(app.button(/^Grenze zur Sättigung/));
  await expect(app.value("Kollektor–Emitter")).toHaveText("650 mV");
  await expect(formula).toBeVisible();
  await app.slider("Kollektor–Emitter").press("ArrowUp");
  await expect(formula).toBeVisible();
});

test("a value field: the tap marks the number, says the range and Enter gives the focus back", async ({
  app,
  page,
}) => {
  await app.open();
  const button = app.value("Spannung");
  await app.press(button);
  const field = page.getByRole("textbox", { name: "Spannung", exact: true });
  await expect(field).toBeFocused();
  expect(
    await field.evaluate(
      (e) =>
        getSelection()?.toString() ||
        (e as HTMLInputElement).value.slice(
          (e as HTMLInputElement).selectionStart!,
          (e as HTMLInputElement).selectionEnd!,
        ),
    ),
  ).toBe("0");
  await expect(field).toHaveAccessibleDescription("Bereich −16,0 V bis 1,00 V");
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await page.keyboard.type("0,4");
  await expect(app.computed("Stromdichte")).not.toHaveText("0 A/cm²");
  await page.keyboard.press("Enter");
  await expect(field).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveText("400 mV");
});

test("a value field says what is wrong and lies wholly on the screen with its range", async ({
  app,
  page,
}) => {
  await app.open("#sim=mosfet");
  for (const name of ["Substrat–Source", "Drain–Source", "Kanallänge"]) {
    await app.press(app.value(name));
    const field = page.getByRole("textbox", { name, exact: true });
    await field.fill("x");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAccessibleDescription(/Keine lesbare Zahl\./);
    const range = page.getByText(/^Bereich /);
    await expect(range).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/^Keine lesbare Zahl\./)).toBeInViewport({
      ratio: 1,
    });
    await expect(field).toBeInViewport({ ratio: 1 });
    await field.press("Escape");
    await expect(field).toBeHidden();
    await expect(app.value(name)).toBeFocused();
  }
});

test("a value field keeps what was typed when one goes on elsewhere", async ({
  app,
  page,
}) => {
  await app.open();
  await app.press(app.value("Spannung"));
  const field = page.getByRole("textbox", { name: "Spannung", exact: true });
  await field.fill("0,3");
  await page.keyboard.press("Tab");
  await expect(field).toBeHidden();
  await expect(app.value("Spannung")).toHaveText("300 mV");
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

test("the outer handles lie wholly in the device, with room for a finger", async ({
  app,
}) => {
  await app.open("#sim=bipolar");
  const device = await boxOf(app.device);
  for (const name of [
    "Weite des Emitters ziehen",
    "Weite der Basis ziehen",
    "Weite des Kollektors ziehen",
  ]) {
    const { x, y, width, height } = await boxOf(app.slider(name));
    // For the mouse half of what surrounds the bar may stick out, never the bar.
    const out = app.phone ? 0 : 4;
    expect(x).toBeGreaterThanOrEqual(device.x - out);
    expect(x + width).toBeLessThanOrEqual(device.x + device.width + out);
    expect(height).toBeGreaterThanOrEqual(app.phone ? 44 : 24);
    expect(width).toBeGreaterThanOrEqual(app.phone ? 44 : 16);
    expect(Math.abs(y + height / 2 - middle(device).y)).toBeLessThan(2);
  }
});

test("material: a menu, which gives the focus back to its tile", async ({
  app,
}) => {
  await app.open();
  await app.setup(async () => {
    const tile = app.button("Si Material, Material wählen");
    await app.press(tile);
    for (const name of ["Si", "Ge", "GaAs", "GaN"])
      await expect(app.entry(name)).toBeVisible();
    await app.press(app.entry("Ge"));
    await expect(app.button("Ge Material, Material wählen")).toBeFocused();
  });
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

test("lifetime, channel doping and photon energy stand behind their button", async ({
  app,
  page,
}) => {
  for (const [sim, button, title, slider] of [
    [
      "junction",
      /Lebensdauer, Rekombinationszentren$/,
      "Rekombinationszentren",
      "Lebensdauer",
    ],
    [
      "junction",
      "Licht, Photonenenergie",
      "Photonenenergie",
      "Photonenenergie",
    ],
    ["mosfet", "ohne Kanaldotierung", "Kanaldotierung", "Kanaldotierung"],
  ] as const) {
    await openAnew(app, `#sim=${sim}`);
    await app.setup(async () => {
      await app.press(app.button(button));
      const popup = page.getByRole("dialog", { name: title, exact: true });
      const value = popup.getByRole("button", { name: /, Wert eingeben$/ });
      const before = await value.innerText();
      await popup
        .getByRole("slider", { name: slider, exact: true })
        .press("PageUp");
      await expect(value).not.toHaveText(before);
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
    });
  }
});

test("metal instead of the p region takes its doping, its width and its handle away, and back", async ({
  app,
}) => {
  await app.open("#sim=junction");
  await app.setup(async () => {
    await app.pick("p-Gebiet", "Metall");
    await expect(app.button("Metall")).toBeFocused();
    await expect(app.slider("p-Gebiet")).toHaveCount(0);
  });
  await expect(app.slider("Weite des p-Gebiets ziehen")).toHaveCount(0);
  await expect(app.value("Weite des p-Gebiets")).toHaveCount(0);
  await app.setup(async () => {
    await app.pick("Metall", "p-Gebiet");
    await expect(app.slider("p-Gebiet")).toBeVisible();
  });
  await expect(app.value("Weite des p-Gebiets")).toHaveText("300 µm");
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
  await (app.phone ? add.tap({ force: true }) : add.click({ force: true }));
  await expect(
    page.getByRole("listitem").filter({
      hasText: "Einen Schatten mit diesen Einstellungen gibt es schon.",
    }),
  ).toBeVisible();
  await app.slider("Spannung").press("ArrowUp");
  await expect(add).not.toHaveAttribute("aria-disabled", "true");
});

test("a held step button goes on stepping until it is let go", async ({
  app,
  page,
}) => {
  test.skip(app.phone, "the mouse holds the button");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await app.open("#sim=crystal&U=2");
  await app.press(app.button("Pause"));
  const { x, y } = middle(await boxOf(app.button("Schritt vor")));
  await page.mouse.move(x, y);
  let before = await picture(app.device);
  await page.mouse.down();
  for (let times = 0; times < 3; times++) {
    await changesFrom(app.device, before);
    before = await picture(app.device);
  }
  await page.mouse.up();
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
});

test("link and reset say what they did", async ({ app, page }) => {
  await app.open("#sim=junction&U=0.5");
  await app.setup(async () => {
    await app.press(app.button("Auf den Ausgangszustand zurücksetzen"));
  });
  await expect(app.value("Spannung")).toHaveText("0 V");
  await expect(page).toHaveURL(/sim=junction/);
});
