import type { Paper } from "~/components/canvas/paper";
import type { Lens } from "~/lib/lenses";

import { drawAcross } from "./across";
import { drawAlong } from "./along";
import { drawBands } from "./bands";
import { drawCurrents } from "./currents";
import { drawDensities } from "./densities";
import { drawField } from "./field";
import type { View } from "./view";

const LENSES: Readonly<
  Record<Lens, (paper: Paper, view: View<never>) => void>
> = {
  bands: drawBands,
  densities: drawDensities,
  field: drawField,
  currents: drawCurrents,
  cross: drawAcross,
  along: drawAlong,
};

/** The lens has to be one of the state's simulation. */
export const drawLens = (paper: Paper, lens: Lens, view: View) =>
  LENSES[lens](paper, view as View<never>);
