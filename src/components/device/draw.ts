import type { Paper } from "~/components/canvas/paper";

import { drawBar } from "./bar";
import { drawMosfet } from "./mosfet";
import { drawThought } from "./thought";
import type { View } from "./view";

export function drawDevice(paper: Paper, view: View) {
  const { state, thought } = view;
  if (state.simulation === "junction" && thought !== null)
    drawThought(paper, { state, seconds: thought });
  else if (state.simulation === "mosfet") drawMosfet(paper, { ...view, state });
  else drawBar(paper, { ...view, state });
}
