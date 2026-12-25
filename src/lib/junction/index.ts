import type { Device } from "~/lib/device";

import { hints, hintsOnCard, limits } from "./cases";
import { charts } from "./charts";
import { marks } from "./marks";
import { begin } from "./process";
import { solve } from "./solve";

export type { JunctionHint } from "./cases";
export { isSwitchedIntoReverse } from "./process";

export const junction: Device<"junction"> = {
  solve,
  hints,
  hintsOnCard,
  limits,
  marks,
  charts,
  begin,
};
