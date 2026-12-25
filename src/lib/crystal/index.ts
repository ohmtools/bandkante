import type { Device } from "~/lib/device";

import { solve } from "./solve";

export const crystal: Device<"crystal"> = {
  solve,
  hints: () => [],
  hintsOnCard: () => [],
  limits: () => [],
  marks: () => [],
  charts: {},
};
