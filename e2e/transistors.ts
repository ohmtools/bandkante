import type { Locator } from "@playwright/test";

import { expect, type App } from "./app";

export type Given = Record<string, unknown>;

/** The link of a transistor; what is left out has its default, `c.<name>` changes a constant */
export const link = (
  sim: "bipolar" | "mosfet",
  given: Given = {},
  lens?: string,
) =>
  `#${new URLSearchParams({
    sim,
    ...Object.fromEntries(
      Object.entries(given).map(([name, value]) => [name, String(value)]),
    ),
    ...(lens && { lens }),
  })}`;

/** Number, German and English name of every case and hint */
export const BIPOLAR = {
  shortBase: ["K4.1", "Kurze Basis", "Short base"],
  longBase: ["K4.1", "Lange Basis", "Long base"],
  profileEnds: [
    "K4.2",
    "Endpunkte des Basisprofils",
    "End points of the base profile",
  ],
  emitterDoping: ["K4.3", "Emitterdotierung", "Emitter doping"],
  inverse: ["K4.4", "Aktiv-invers", "Reverse active"],
  earlyWeak: [
    "K4.5",
    "RLZ wächst in den Kollektor",
    "Depletion grows into the collector",
  ],
  earlyStrong: ["K4.5", "RLZ frisst die Basis", "Depletion eats the base"],
  lowCurrent: ["K4.6", "Kleiner Strom", "Low current"],
  highCurrent: ["K4.6", "Großer Strom", "High current"],
  baseLifetime: ["K4.7", "Lebensdauer in der Basis", "Lifetime in the base"],
  temperature: ["K4.8", "Temperatur", "Temperature"],
  pnp: ["K4.10", "npn gegen pnp", "npn versus pnp"],
  avalanche: ["K4.11", "Lawine am Kollektor", "Avalanche at the collector"],
  active: ["", "Aktiv-normal", "Forward active"],
  saturation: ["", "Sättigung", "Saturation"],
  cutoff: ["", "Gesperrt", "Cut-off"],
  equilibrium: ["", "Gleichgewicht", "Equilibrium"],
} as const;

export const MOSFET = {
  cutoff: ["K5.2", "Sperrbereich, Unterschwelle", "Cut-off, subthreshold"],
  substrate: ["K5.3", "Substratdotierung", "Substrate doping"],
  oxide: ["K5.4", "Oxiddicke", "Oxide thickness"],
  saturation: ["K5.5", "Sättigung", "Saturation"],
  triode: ["K5.5", "Triode", "Triode"],
  pinch: ["K5.5", "Abschnürung", "Pinch-off"],
  shortChannel: ["K5.6", "Kurzer Kanal", "Short channel"],
  bodyEffect: ["K5.7", "Substratvorspannung", "Body effect"],
  tempCross: ["K5.8", "Temperatur-Kreuzungspunkt", "Temperature crossover"],
  pfet: ["K5.9", "nFET gegen pFET", "nFET versus pFET"],
  depletionType: ["K5.10", "Verarmungstyp", "Depletion type"],
  quasiFermi: [
    "K5.12",
    "Quasi-Fermi längs des Kanals",
    "Quasi-Fermi level along the channel",
  ],
  interface: ["K5.13", "Grenzfläche bremst", "The interface slows down"],
  swapped: ["K5.15", "Drain und Source vertauscht", "Drain and source swapped"],
} as const;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The effects on the card of the measurement, the case first: their names, each with its number if it has one */
export async function onCard(
  measurement: Locator,
  effects: readonly (readonly [string, string, string])[],
) {
  const names = effects.map(
    ([number, name]) => `${escaped(name)}\\s*${escaped(number)}`,
  );
  await expect(measurement).toContainText(
    new RegExp(names.join("[^]*") || "^$"),
  );
}

/** How many effects with a number the card shows */
export const numbersOnCard = async (measurement: Locator) =>
  (await measurement.innerText()).match(/K[45]\.\d+/g)?.length ?? 0;

/** A link as if typed into a new tab; on the phone an open measurement would come back over the device */
export async function openAnew(app: App, hash: string) {
  if (app.phone && (await app.panel("Messung").isVisible()))
    await app.closePanel("Messung");
  await app.page.goto("about:blank");
  await app.open(hash);
}

/** The measurement, open from the start where there is room for it */
export async function measurement(app: App) {
  const panel = app.panel("Messung");
  if (app.phone) await app.openPanel("Messung");
  await expect(panel).toBeVisible();
  return panel;
}

/** A value of the measurement, which opens its formula */
export const row = (panel: Locator, name: string) =>
  panel.getByRole("button", { name: new RegExp(`^${escaped(name)}: `) });

/** Shows a chart of the measurement and gives the picture of it */
export async function chart(app: App, name: string) {
  const menu = app.button(/^Diagramm wählen: /);
  if (!(await menu.innerText()).includes(name))
    await app.pick(/^Diagramm wählen: /, name);
  const shown = app
    .panel("Messung")
    .getByRole("img", { name: new RegExp(`^${escaped(name)}\\. `) });
  await expect(shown).toBeVisible();
  return shown;
}

/** The message that a limit held a control back */
export const stopped = (app: App, reason: string | RegExp) =>
  expect(
    app.page
      .getByRole("region", { name: /^Benachrichtigungen/ })
      .getByRole("listitem")
      .filter({ hasText: "Grenze erreicht" })
      .filter({ hasText: reason }),
  ).toBeVisible();
