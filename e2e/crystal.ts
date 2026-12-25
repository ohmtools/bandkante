import type { Locator } from "@playwright/test";

import { expect, type App } from "./app";

export type Given = Record<string, unknown> & {
  constants?: Record<string, number>;
};

/** The link of a crystal; what is left out has its default */
export function crystal(
  { constants = {}, ...given }: Given = {},
  lens = "bands",
) {
  const link = new URLSearchParams({ sim: "crystal", material: "Si" });
  for (const [name, value] of Object.entries(given))
    link.set(name, String(value));
  for (const [name, value] of Object.entries(constants))
    link.set(`c.${name}`, String(value));
  link.set("lens", lens);
  return `#${link}`;
}

/** Opens the link in an empty page: from one crystal to the next only the hash changes, and the old one is still there for a moment. */
export async function open(app: App, given?: Given, lens?: string) {
  await app.page.goto("about:blank");
  await app.open(crystal(given, lens));
}

/** Every effect of the crystal: its number and its name */
export const EFFECTS: Record<string, [string, string]> = {
  freezeout: ["K1.1", "Ausfrieren"],
  exhaustion: ["K1.2", "Störstellenerschöpfung"],
  intrinsic: ["K1.3", "Eigenleitung"],
  minorities: ["K1.4", "Minoritäten im Keller"],
  ptc: ["K1.5", "Kaltleiter"],
  ntc: ["K1.5", "Heißleiter"],
  insulator: ["K1.6", "Isolator"],
  fermiEdge: ["K1.7", "Fermi-Kante"],
  compensation: ["K1.8", "Kompensation"],
  ohm: ["K2.1", "Ohmsches Verhalten"],
  saturation: ["K2.1", "Sättigung der Driftgeschwindigkeit"],
  electronHole: ["K2.2", "Elektron gegen Loch"],
  scattering: ["K2.3", "Wer streut"],
  weakInjection: ["K2.4", "Schwache Injektion"],
  strongInjection: ["K2.5", "Starke Injektion"],
  lifetime: ["K2.6", "Lange und kurze Lebensdauer"],
  longSample: ["K2.7", "Langes Gebiet"],
  shortSample: ["K2.7", "Kurzes Gebiet"],
  photonWeak: ["K2.9", "Photon zu schwach"],
  fieldLight: ["K2.10", "Feld plus Licht"],
};

export const effectName = (key: string) => EFFECTS[key]![1];

/** The panel of the measurement: on the desktop it is there from the start */
export async function measurement(app: App) {
  if (app.phone) return app.openPanel("Messung");
  await expect(app.panel("Messung")).toBeVisible();
  return app.panel("Messung");
}

/** The name of an effect on the card of the measurement */
export const onCard = (panel: Locator, key: string) =>
  panel.getByText(effectName(key), { exact: true });

/** The area of the device that a finger or the mouse reaches */
export const surface = (app: App) =>
  app.page.getByRole("group", { name: /^Tippen oder Ziehen im Bauelement/ });

/** Puts the read head at the share u of the width */
export async function read(app: App, u: number) {
  const { width, height } = (await surface(app).boundingBox())!;
  const position = { x: width * u, y: height * 0.7 };
  if (app.phone) await surface(app).tap({ position });
  else {
    await surface(app).click({ position });
    await app.page.mouse.move(0, 0);
  }
}

/** Rows of the canvas (0 top, 1 bottom) with the colour of a token: in the column at u, or the share of all pixels */
const pixels = (canvas: Locator, name: string, u?: number) =>
  canvas.evaluate(
    (element, { name, u }) => {
      const canvas = element as HTMLCanvasElement;
      const probe = new OffscreenCanvas(1, 1).getContext("2d")!;
      probe.fillStyle = getComputedStyle(document.documentElement)
        .getPropertyValue(`--${name}`)
        .trim();
      probe.fillRect(0, 0, 1, 1);
      const colour = probe.getImageData(0, 0, 1, 1).data;
      const x = u === undefined ? 0 : Math.floor(u * canvas.width);
      const width = u === undefined ? canvas.width : 1;
      const { data } = canvas
        .getContext("2d")!
        .getImageData(x, 0, width, canvas.height);
      const rows: number[] = [];
      for (let i = 0; i < data.length; i += 4) {
        const off = [0, 1, 2].map((k) => Math.abs(data[i + k]! - colour[k]!));
        if (data[i + 3]! > 200 && Math.max(...off) < (u === undefined ? 3 : 40))
          rows.push(Math.floor(i / 4 / width) / canvas.height);
      }
      return { rows, share: (rows.length * 4) / data.length };
    },
    { name, u },
  );

/** How much of the picture has exactly the colour of the token */
export const share = async (canvas: Locator, token: string) =>
  (await pixels(canvas, token)).share;

/** How high a line in this colour stands at u: 0 at the bottom, 1 at the top; the highest, if there are several */
export async function height(canvas: Locator, token: string, u: number) {
  const { rows } = await pixels(canvas, token, u);
  return rows.length ? 1 - Math.min(...rows) : Number.NaN;
}
