import type { Paper } from "~/components/canvas/paper";
import type { State } from "~/lib/device";

import { drawBar, drawOnBar } from "./bar";
import { drawMosfet, drawOnMosfet } from "./mosfet";
import type { View } from "./view";

/** The device without its carriers */
export function drawDevice(paper: Paper, state: State) {
  if (state.simulation === "mosfet") drawMosfet(paper, state);
  else drawBar(paper, state);
}

/** What lies over the carriers: names, the edge of the device, read head or cut */
export function drawOnDevice(paper: Paper, view: View) {
  const { state } = view;
  if (state.simulation === "mosfet") drawOnMosfet(paper, { ...view, state });
  else drawOnBar(paper, { ...view, state });
}
