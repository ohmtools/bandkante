import type { Device } from "~/lib/device";

import { hints, hintsOnCard, limits } from "./cases";
import { describe } from "./describe";
import { operateAt } from "./steady";

export type { JunctionHint } from "./cases";

export const junction: Device<"junction"> = {
  solve: (settings, constants) => describe(operateAt(settings, constants)),
  hints,
  hintsOnCard,
  limits,
  marks: () => [],
  charts: {},
};
