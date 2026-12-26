import { isMirrored } from "~/lib/mirror";
import type { Settings, Values } from "~/lib/parameters";

/** Do scales and signs stay? Else each control would write its value anew while another one is dragged. */
export const hasSameScales = (one: Settings, other: Settings) =>
  isMirrored(one) === isMirrored(other) &&
  (one as Values).material === (other as Values).material;
