import type { Locator } from "@playwright/test";

import type { App } from "./app";
import { link, openAnew } from "./bench";
import { inColour } from "./pictures";

type Given = Record<string, unknown> & {
  constants?: Record<string, number>;
};

/** The link of a crystal; what is left out has its default */
export function crystal(
  { constants = {}, ...given }: Given = {},
  lens = "bands",
) {
  const changed = Object.entries(constants).map(([name, value]) => [
    `c.${name}`,
    value,
  ]);
  const all = { material: "Si", ...given, ...Object.fromEntries(changed) };
  return link("crystal", all, lens);
}

export const open = (app: App, given?: Given, lens?: string) =>
  openAnew(app, crystal(given, lens));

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

/** The name of an effect on the card of the measurement */
export const onCard = (panel: Locator, key: string) =>
  panel.getByText(effectName(key), { exact: true });

/** How much of the picture has exactly the colour of the token */
export const share = async (canvas: Locator, token: string) =>
  (await inColour(canvas, token)).share;

/** How high a line in this colour stands at u: 0 at the bottom, 1 at the top; the highest, if there are several */
export async function height(canvas: Locator, token: string, u: number) {
  const { rows } = await inColour(canvas, token, { from: u, to: u, by: 39 });
  return rows.length ? 1 - Math.min(...rows) : Number.NaN;
}
