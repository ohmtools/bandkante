import type { Paper } from "~/components/canvas/paper";
import type { State } from "~/lib/device";
import type { Lens } from "~/lib/lenses";

import { drawAcross } from "./across";
import { drawAlong } from "./along";
import { drawBands, drawOnBands, type OnBands } from "./bands";
import { drawCurrents } from "./currents";
import { drawDensities } from "./densities";
import { drawField } from "./field";
import { drawMinorities } from "./minorities";
import type { View } from "./view";

const LENSES: Readonly<
  Record<Lens, (paper: Paper, view: View<never>) => void>
> = {
  bands: drawBands,
  densities: drawDensities,
  minorities: drawMinorities,
  field: drawField,
  currents: drawCurrents,
  cross: drawAcross,
  along: drawAlong,
};

/** Carriers below the bands, on a paper of their own: they move in every frame. */
export const drawCarriers = (paper: Paper, view: OnBands<State>) =>
  drawOnBands(paper, view as OnBands);

/** The lens has to be one of the state's simulation. */
export const drawLens = (paper: Paper, lens: Lens, view: View) =>
  LENSES[lens](paper, view as View<never>);
