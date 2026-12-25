import { expect, picture, returnsTo, test, WITHOUT_MOTION } from "./app";
import { boxOf, middle, surface } from "./bench";
import {
  along,
  clashes,
  column,
  like,
  link,
  mixed,
  noteWriting,
  openMap,
  reference,
  seen,
  show,
  spot,
  texts,
  token,
  written,
} from "./pictures";

test.use(WITHOUT_MOTION);

type Region = { kind: string; u0: number; u1: number };
type Place = { regions: Region[]; effect: number };
const PLACES = reference<Record<string, unknown>, Place>(
  "pictures-places",
).cases.filter(({ sim, expected }) => sim && expected.regions);
const place = (name: string) => {
  const found = PLACES.find((one) => one.name === name);
  if (!found) throw new Error(name);
  return found;
};

const FILLS: Record<string, string> = {
  p: "kind-pr",
  n: "kind-ue",
  intrinsic: "muted",
  depletion: "background",
};

for (const name of [
  "crystal, ND 0, NA 1e15",
  "crystal, ND 1e16, NA 1e16",
  "junction, initial",
  "junction, U -5",
  "junction, NA 1e15, ND 1e18, U -5",
  "junction, metal true, U -5",
  "bipolar, initial",
  "bipolar, type pnp",
  "bipolar, WB 0.002",
])
  test(`${name}: each region has its colour and its place on the screen`, async ({
    app,
    page,
  }) => {
    const { sim, given, expected } = place(name);
    await show(app, sim, given);
    const image = await seen(app.device);
    for (const { kind, u0, u1 } of expected.regions) {
      const [x0, x1] = [u0 * image.width + 2, u1 * image.width - 2];
      if (x1 - x0 < 6) continue;
      const colour =
        kind === "metal"
          ? mixed(
              await token(page, "ring"),
              await token(page, "background"),
              0.45,
            )
          : await token(page, FILLS[kind]!);
      // Above the ions, below the rounded corners
      const part = [u0 ? x0 : 12, u1 < 1 ? x1 : image.width - 12] as const;
      const shares = [2, 3, 4].map((y) =>
        along(image, colour, [part[0], y], [part[1], y]),
      );
      expect(
        Math.max(...shares),
        `${kind} from ${u0} to ${u1}`,
      ).toBeGreaterThan(0.85);
    }
  });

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

const TITLES: Record<string, Record<string, string[]>> = {
  crystal: {
    bands: ["Energie W in eV", "Ort x →"],
    densities: ["Dichten n, p in cm⁻³", "Ort x →"],
  },
  junction: {
    bands: ["Energie W in eV", "Ort x →"],
    field: [
      "Raumladung ϱ in As/cm³",
      "Feldstärke E in kV/cm",
      "Potential φ in V",
      "Ort x →",
    ],
    densities: ["Dichten n, p in cm⁻³", "Ort x →"],
  },
  bipolar: {
    bands: ["Energie W in eV", "Ort x →"],
    densities: ["Dichten n, p in cm⁻³", "Ort x →"],
    currents: [
      "Breite der Bänder ∝ Stromdichte",
      "Ort x →",
      "①",
      "②",
      "③",
      "④",
    ],
    field: [
      "Raumladung ϱ in As/cm³",
      "Feldstärke E in kV/cm",
      "Potential φ in V",
    ],
  },
  mosfet: {
    cross: ["Energie W in eV", "Dichten n, p in cm⁻³ (log)", "Tiefe y →"],
    along: [
      "Spannung im Kanal U in V",
      "Kanalladung Q_K in As/cm²",
      "Leitungsband W_L in eV",
      "Ort x im Kanal, Source → Drain",
    ],
  },
};
const NAMES: Record<string, string[]> = {
  bands: ["W_L", "W_V", "W_F"],
  densities: ["n", "p", "n_i"],
};

for (const [sim, lenses] of Object.entries(TITLES))
  for (const [lens, titles] of Object.entries(lenses))
    test(`${sim}, ${lens}: axes, numbers and curves are named, and no text lies on another`, async ({
      app,
      page,
    }) => {
      await noteWriting(page);
      await app.open(link(sim, { lens }));
      const all = await written(app.lens);
      const words = all.map(({ text }) => text);
      for (const title of titles)
        expect(
          words.some((text) => text.startsWith(title)),
          `${title} in ${words.join(" | ")}`,
        ).toBe(true);
      for (const name of NAMES[lens] ?? [])
        expect(
          words.some((text) => text === name || text === `${name}n`),
          `${name} in ${words.join(" | ")}`,
        ).toBe(true);
      const { width, height } = await boxOf(app.lens);
      expect(clashes(all, width, height)).toEqual([]);
    });

test("source, gate, drain, wells and substrate have their names, those of the pFET the other way round", async ({
  app,
  page,
}) => {
  await noteWriting(page);
  await show(app, "mosfet");
  const names = await texts(app.device);
  // On the phone the contacts are too narrow for most of theirs.
  if (!app.phone)
    for (const name of ["Source", "Drain", "Gate"])
      expect(names).toContain(name);
  expect(names.filter((name) => name === "n⁺")).toHaveLength(2);
  expect(names).toContain("p-Substrat");
  await show(app, "mosfet", { type: "pfet" });
  const turned = await texts(app.device);
  expect(turned.filter((name) => name === "p⁺")).toHaveLength(2);
  expect(turned).toContain("n-Substrat");
});

test("the glow of recombination: light in the colour of the material, else heat, none in reverse", async ({
  app,
  page,
}) => {
  const share = async (name: string) => {
    const colour = await token(page, name);
    const image = await seen(app.device);
    // At the junction, the strongest tint of the colour
    const [x, y] = [0.42 * image.width, image.height / 2];
    let best = 0;
    const under = await token(page, "background");
    for (const part of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
      const tint = mixed(colour, under, part);
      if (along(image, tint, [x + 2, y - 30], [x + 2, y + 30], 14) > 0.3)
        best = part;
    }
    return best;
  };
  await show(app, "junction", { material: "GaAs", U: 1.2 });
  expect(await share("accent-red")).toBeGreaterThan(0.4);
  await show(app, "junction", { material: "GaN", U: 3.4 });
  expect(await share("kind-s-border")).toBeGreaterThan(0.4);
  await show(app, "junction", { material: "GaAs", U: -5 });
  expect(await share("accent-red")).toBe(0);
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

test("the measurement marks where the device stands on the curve", async ({
  app,
  page,
}) => {
  await show(app, "junction", { U: 0.45 });
  const panel = app.phone
    ? await app.openPanel("Messung")
    : app.panel("Messung");
  const chart = panel.getByRole("img", { name: /^Kennlinie/ });
  await expect(chart).toBeVisible();
  await expect(
    panel.getByText("Spannung U in V", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText("Stromdichte |j| in A/cm²", { exact: true }),
  ).toBeVisible();
  const image = await seen(chart);
  const red = await token(page, "accent-red");
  const point = spot(image, red, 30);
  // The place of 0.45 V between the numbers 0 and 0.5
  const [zero, half] = [
    middle(await boxOf(panel.getByText("0", { exact: true }).first())),
    middle(await boxOf(panel.getByText("0,5", { exact: true }))),
  ];
  const { x } = await boxOf(chart);
  expect(point.size).toBeGreaterThan(50);
  expect(point.x + x).toBeGreaterThan(zero.x + 0.8 * (half.x - zero.x));
  expect(point.x + x).toBeLessThan(half.x + 1);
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
