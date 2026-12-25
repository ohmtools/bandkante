import type { Lens } from "~/lib/lenses";
import type { TextKey } from "~/lib/texts";

export const LENS_NAMES: Readonly<Record<Lens, TextKey>> = {
  bands: "lensBands",
  field: "lensField",
  densities: "lensDensities",
  currents: "lensCurrents",
  cross: "lensCross",
  along: "lensAlong",
};
