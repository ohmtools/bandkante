import type { Locator } from "@playwright/test";
import { expect, type App } from "./app";

/** The address of a simulation with settings that differ from its start */
export const at = (sim: string, ...settings: string[]) =>
  `#${[`sim=${sim}`, ...settings].join("&")}`;

/** A calculated value by its name; some stand beside their symbol: "w = 1,46 µm, Weite der RLZ" */
export const calculated = (app: App, name: string) =>
  app.button(new RegExp(`^(${name}: (?!Regler).*|\\S+ = .*, ${name})$`));

export const formulaOf = (app: App, name: string) =>
  app.page.getByRole("dialog", { name: `Formel zu ${name}`, exact: true });

export async function openFormula(app: App, name: string, by?: "keyboard") {
  if (by) await calculated(app, name).press("Enter");
  else await app.press(calculated(app, name));
  const formula = formulaOf(app, name);
  await expect(formula).toBeVisible();
  return formula;
}

export async function closeFormula(app: App, formula: Locator) {
  await app.page.keyboard.press("Escape");
  await expect(formula).toHaveCount(0);
}

/** On the phone the values below the chart stand on a page of their own. */
export const measurement = async (app: App) => {
  if (app.phone) await app.openPanel("Messung");
};

/** The field of a parameter, opened */
export async function field(app: App, name: string) {
  await app.press(app.value(name));
  return app.page.getByRole("textbox", { name, exact: true });
}

export const limit = (app: App) =>
  app.page.getByText("Grenze erreicht", { exact: true });

/** The field of a constant in the open settings, its group unfolded */
export async function constant(
  app: App,
  settings: Locator,
  group: string,
  name: string | RegExp,
) {
  const heading = settings.getByRole("button", {
    name: new RegExp(`^${group}`),
  });
  if ((await heading.getAttribute("aria-expanded")) !== "true")
    await app.press(heading);
  return settings.getByRole("textbox", { name, exact: true });
}

/** What each device shows besides its settings: the name of the value and where its formula stands in the lecture notes */
export const VALUES = [
  {
    device: "the crystal",
    hash: at("crystal", "U=2"),
    pages: {
      Leitfähigkeit: "S. 73",
      Stromdichte: "S. 70, 73",
      Elektronendichte: "abgeleitet aus S. 34, 49",
      Löcherdichte: "S. 52–53",
      Eigenleitungsdichte: "S. 43",
    },
  },
  {
    device: "the pn junction",
    hash: at("junction", "U=-5"),
    pages: {
      Stromdichte: "S. 127, 138–140, 189",
      "Weite der RLZ": "S. 122",
      Diffusionsspannung: "S. 117",
      Barriere: "S. 122",
      "Größte Feldstärke": "S. 108",
    },
  },
  {
    device: "the Schottky diode",
    hash: at("junction", "metal=1", "U=0.2"),
    pages: {
      Stromdichte: "über das Skript hinaus",
      "Weite der RLZ": "abgeleitet aus S. 122, 176",
      Diffusionsspannung: "abgeleitet aus S. 176",
      Barriere: "S. 122",
      "Größte Feldstärke": "S. 108",
    },
  },
  {
    device: "the npn transistor",
    hash: at("bipolar"),
    pages: {
      Emitterstromdichte: "S. 195",
      Basisstromdichte: "S. 195",
      Kollektorstromdichte: "S. 198",
      Stromverstärkung: "S. 198",
      Emitterwirkungsgrad: "S. 190",
      Transportfaktor: "S. 190",
      "Neutrale Basisweite": "S. 187, 201",
      "Diffusionslänge der Elektronen": "S. 89",
    },
  },
  {
    device: "the pnp transistor",
    hash: at("bipolar", "type=pnp"),
    pages: {
      Emitterstromdichte: "S. 195",
      Kollektorstromdichte: "S. 198",
      Emitterwirkungsgrad: "S. 190",
      "Diffusionslänge der Löcher": "S. 89",
    },
  },
  {
    device: "the n-channel MOSFET",
    hash: at("mosfet"),
    pages: {
      "Drainstrom je µm Weite": "S. 274–279, 299, 320",
      Schwellspannung: "S. 283, 304, 321",
      Sättigungsspannung: "S. 265, 268",
      Steilheit: "S. 278",
      Gatestromdichte: "abgeleitet aus S. 282",
      "Feldstärke im Oxid": "S. 282",
    },
  },
  {
    device: "the p-channel MOSFET, swapped and with body bias",
    hash: at("mosfet", "type=pfet", "UDS=-0.4", "UBS=-1"),
    pages: {
      "Drainstrom je µm Weite": "S. 274–279, 299, 320",
      Schwellspannung: "S. 283, 304, 321",
      Sättigungsspannung: "S. 265, 268",
      Steilheit: "abgeleitet aus S. 277",
    },
  },
] as const;
