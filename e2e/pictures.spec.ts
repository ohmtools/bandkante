import { expect, picture, returnsTo, test, WITHOUT_MOTION } from "./app";
import { boxOf, surface } from "./bench";
import { column, like, openMap, place, seen, show, token } from "./pictures";

test.use(WITHOUT_MOTION);

for (const name of ["junction, U -5", "bipolar, initial"])
  test(`${name}: device and lens show the same place below each other, the lens marks the edges of the depletion zones`, async ({
    app,
    page,
  }) => {
    const { sim, given, expected } = place(name);
    await show(app, sim, given);
    const [device, lens] = [await boxOf(app.device), await boxOf(app.lens)];
    expect(Math.abs(device.x - lens.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(device.width - lens.width)).toBeLessThanOrEqual(2);
    const image = await seen(app.lens);
    const ring = await token(page, "ring");
    const edges = expected.regions
      .filter(({ kind }) => kind === "depletion")
      .flatMap(({ u0, u1 }) => [u0, u1]);
    for (const u of edges)
      expect(
        column(image, ring, u * image.width, 30),
        `a dashed line at ${u}`,
      ).toBeGreaterThan(0.28);
    const between = (edges[0]! + edges[1]!) / 2;
    expect(column(image, ring, between * image.width, 30)).toBeLessThan(0.2);
  });

test("the read head stands at the same place in the device and in the lens, until it is taken away", async ({
  app,
  page,
}) => {
  await show(app, "junction");
  const before = await picture(app.lens);
  const { width, height } = await boxOf(app.device);
  const position = { x: 0.7 * width, y: 0.7 * height };
  if (app.phone) await surface(page).tap({ position });
  else await surface(page).click({ position });
  if (!app.phone) await page.mouse.move(0, 0);
  await expect(app.button("Lesekopf entfernen")).toBeVisible();
  const red = await token(page, "accent-red");
  for (const canvas of [app.device, app.lens]) {
    const image = await seen(canvas);
    expect(column(image, red, 0.7 * image.width, 40)).toBeGreaterThan(0.6);
    expect(column(image, red, 0.6 * image.width, 40)).toBe(0);
  }
  await app.press(app.button("Lesekopf entfernen"));
  if (!app.phone) await page.mouse.move(0, 0);
  await returnsTo(app.lens, before);
});

test("the cut of the MOSFET stands at the same place of the channel in the device and in the lens", async ({
  app,
  page,
}) => {
  await show(app, "mosfet", { cut: 0.25, lens: "along" });
  const red = await token(page, "accent-red");
  for (const canvas of [app.device, app.lens]) {
    const image = await seen(canvas);
    expect(column(image, red, 0.35 * image.width, 40)).toBeGreaterThan(0.6);
    expect(column(image, red, 0.5 * image.width, 40)).toBeLessThan(0.1);
  }
});

test("the name of the effect stands over the place where it happens, wholly in the device", async ({
  app,
  page,
}) => {
  for (const [name, effect, atBottom] of [
    ["junction, metal true, U -5", "Sperrbetrieb", false],
    ["bipolar, WB 0.002", "Aktiv-normal", false],
    ["crystal, initial", "Störstellenerschöpfung", false],
    ["mosfet, initial", "Sättigung", true],
  ] as const) {
    const { sim, given, expected } = place(name);
    await show(app, sim, given);
    const device = await boxOf(app.device);
    const names = page.getByText(effect, { exact: true });
    const inside = [];
    for (const one of await names.all()) {
      const box = await one.boundingBox();
      if (box && box.y > device.y && box.y < device.y + device.height)
        inside.push(box);
    }
    expect(inside, effect).toHaveLength(1);
    const { x, y, width, height } = inside[0]!;
    const wished = Math.min(0.85, Math.max(0.15, expected.effect));
    // The dot before the name moves its middle a little; near a side it gives way
    expect(
      Math.abs(x + width / 2 - device.x - wished * device.width),
    ).toBeLessThan(app.phone ? 45 : 12);
    expect(x - device.x).toBeGreaterThanOrEqual(8);
    expect(device.x + device.width - x - width).toBeGreaterThanOrEqual(8);
    if (atBottom)
      expect(device.y + device.height - y - height).toBeLessThan(20);
    else expect(y - device.y).toBeLessThan(20);
  }
});

test("an electron is a filled blue dot, a hole an orange ring", async ({
  app,
  page,
}) => {
  await show(app, "junction");
  const image = await seen(app.device);
  const [electron, hole] = [
    await token(page, "kind-ue-border"),
    await token(page, "kind-pr-border"),
  ];
  // Ions are drawn at 30 % in the neutral regions, so the full colours are those of the carriers.
  const half = (from: number, to: number, colour: typeof electron) => {
    let hits = 0;
    for (let x = from * image.width; x < to * image.width; x += 0.5)
      for (let y = 36; y < image.height - 2; y += 0.5)
        if (like(image.at(x, y), colour)) hits++;
    return hits;
  };
  expect(half(0.02, 0.4, hole)).toBeGreaterThan(200);
  expect(half(0.56, 0.98, electron)).toBeGreaterThan(200);
  expect(half(0.02, 0.4, hole)).toBeGreaterThan(5 * half(0.02, 0.4, electron));
  expect(half(0.56, 0.98, electron)).toBeGreaterThan(
    5 * half(0.56, 0.98, hole),
  );
});

test("the axes of the map are named between their ends, in short where the whole has no room", async ({
  app,
}) => {
  for (const [sim, ends, name] of [
    ["mosfet", ["−3,00 V", "3,00 V"], /UGS in V\s*→$/],
    ["crystal", ["50 K", "800 K"], /T in K\s*→$/],
  ] as const) {
    await show(app, sim);
    const { panel, map } = await openMap(app);
    const below = await boxOf(map);
    const row = [];
    for (const text of [ends[0], name, ends[1]]) {
      const all = panel
        .getByText(text, { exact: true })
        .filter({ visible: true });
      const boxes = await Promise.all(
        (await all.all()).map((one) => boxOf(one)),
      );
      row.push(boxes.find((box) => box.y >= below.y + below.height - 2)!);
    }
    const [from, middleOne, to] = row;
    expect(from!.x).toBeGreaterThanOrEqual(below.x - 2);
    expect(middleOne!.x).toBeGreaterThan(from!.x + from!.width);
    expect(to!.x).toBeGreaterThan(middleOne!.x + middleOne!.width);
    expect(to!.x + to!.width).toBeLessThanOrEqual(below.x + below.width + 2);
  }
});
