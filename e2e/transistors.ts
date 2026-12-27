import type { Locator } from "@playwright/test";

import { type App, escaped, expect } from "./app";
import { chartButton } from "./app-parts";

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

/** A value of the measurement, which opens its formula */
export const row = (panel: Locator, name: string) =>
  panel.getByRole("button", { name: new RegExp(`^${escaped(name)}: `) });

/** Shows a chart of the measurement and gives the picture of it */
export async function chart(app: App, name: string) {
  const menu = app.button(chartButton);
  if (!(await menu.innerText()).includes(name))
    await app.pick(chartButton, name);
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
      .getByRole("region", { name: /^Meldungen/ })
      .getByRole("listitem")
      .filter({ hasText: "Grenze erreicht" })
      .filter({ hasText: reason }),
  ).toBeVisible();
