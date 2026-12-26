import type { Constants } from "~/lib/constants";

import type { MaterialAt } from "./material";
import { injection } from "./minorities";

/** Generation (U < 0) and recombination in a zone of width w, A/cm² */
export const zoneCurrent = (
  { q, ni, UT }: Pick<MaterialAt, "q" | "ni" | "UT">,
  w: number,
  tau: number,
  U: number,
) => ((q * ni * w) / (2 * tau)) * injection(U, 2 * UT);

/** Of light whose photons have the energy W in eV, cm */
export const wavelength = (W: number, { h, c, q }: Constants) =>
  (h * c) / (q * W);
