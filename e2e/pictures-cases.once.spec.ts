import { expect, test, WITHOUT_MOTION } from "./app";
import { boxOf, link, middle } from "./bench";
import { textsApart } from "./look-pictures";
import {
  along,
  clashes,
  mixed,
  noteWriting,
  place,
  seen,
  show,
  spot,
  texts,
  token,
  written,
} from "./pictures";

test.use(WITHOUT_MOTION);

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

const TITLES: Record<string, Record<string, string[]>> = {
  crystal: {
    bands: ["Energie W in eV", "Ort x →"],
    densities: ["Dichten n, p in cm⁻³ (log)", "Ort x →"],
  },
  junction: {
    bands: ["Energie W in eV", "Ort x →"],
    field: [
      "Raumladung ϱ in As/cm³",
      "Feldstärke E in kV/cm",
      "Potential φ in V",
      "Ort x →",
    ],
    densities: ["Dichten n, p in cm⁻³ (log)", "Ort x →"],
    minorities: ["Minoritäten n_p, p_n in cm⁻³ (linear)", "Ort x →"],
  },
  bipolar: {
    bands: ["Energie W in eV", "Ort x →"],
    densities: ["Dichten n, p in cm⁻³ (log)", "Ort x →"],
    minorities: ["Minoritäten n_p, p_n in cm⁻³ (linear)", "Ort x →"],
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
      "Leitungsband W_L in eV, 0 bei Source",
      "Ort x im Kanal, Source → Drain",
    ],
  },
};

const NAMES: Record<string, string[]> = {
  bands: ["W_L", "W_V", "W_F"],
  densities: ["n", "p", "n_i"],
  minorities: ["n_p", "p_n"],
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
  for (const name of ["Source", "Drain", "Gate"]) expect(names).toContain(name);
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

test("the measurement marks where the device stands on the curve", async ({
  app,
  page,
}) => {
  await show(app, "junction", { U: 0.45 });
  const panel = app.panel("Messung");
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

const TOUCH = { hasTouch: true, isMobile: true };
textsApart([
  { viewport: { width: 667, height: 331 }, ...TOUCH },
  { viewport: { width: 844, height: 390 }, ...TOUCH },
  { viewport: { width: 820, height: 1180 }, ...TOUCH },
  { viewport: { width: 1024, height: 600 } },
]);
