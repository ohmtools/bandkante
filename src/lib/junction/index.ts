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
  // Else it is the zone that charges, and that takes no time beside the lifetime.
  stores: ({ settings, values: { Cs, CD }, light }) =>
    !settings.metal && (!!light?.isStrongEnough || (CD ?? 0) > (Cs ?? 0)),
  charts,
  begin,
};
