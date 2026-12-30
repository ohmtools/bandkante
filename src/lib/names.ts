import type { Lens } from "~/lib/lenses";
import type { TextKey } from "~/lib/texts";

export const LENS_NAMES: Readonly<Record<Lens, TextKey>> = {
  bands: "lensBands",
  field: "lensField",
  densities: "lensDensities",
  minorities: "lensMinorities",
  currents: "lensCurrents",
  cross: "lensCross",
  along: "lensAlong",
};

const WRITTEN: Readonly<Record<string, string>> = {
  SiO2: "SiO₂",
  nfet: "nFET",
  pfet: "pFET",
};

/** A material or the type of a transistor, the same in every language */
export const writtenChoice = (choice: string) => WRITTEN[choice] ?? choice;
