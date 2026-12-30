import type { Paper, Token } from "~/components/canvas/paper";
import { type Places, placesOf } from "~/lib/places";
import type { Region } from "~/lib/profile";

import type { LayeredState } from "../lens/view";
import { drawLength } from "./diffusion";
import { drawHead, drawOutline, within } from "./frame";
import { drawGlow } from "./glow";
import { drawIons, ionsInBar } from "./ions";
import type { View } from "./view";
import { drawVoltage, voltagesInBar } from "./voltages";

/** The depletion zone shows the page, so that its ions stand out. */
const FILLS: Readonly<Record<Region["kind"], [Token, number?] | null>> = {
  p: ["kind-pr"],
  n: ["kind-ue"],
  intrinsic: ["muted"],
  insulator: ["muted"],
  metal: ["ring", 0.45],
  depletion: null,
};

function drawRegions(
  { context, width, height, ink }: Paper,
  { regions }: Places,
) {
  for (const { kind, u0, u1 } of regions) {
    const fill = FILLS[kind];
    if (!fill) continue;
    context.fillStyle = ink(...fill);
    context.fillRect(u0 * width, 0, (u1 - u0) * width, height);
  }
}

/** From the lamp down to all that it lights, too weak photons far paler */
function drawLight(
  { context, width, height, ink }: Paper,
  state: LayeredState,
  { lamp, lit }: Places,
) {
  if (!("light" in state && state.light) || lamp === null || !lit) return;
  const { light } = state.settings;
  const strength = (state.light.isStrongEnough ? 1 : 0.3) * light;
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, ink("warning", 0.08 + 0.22 * strength));
  gradient.addColorStop(1, ink("warning", 0.04 + 0.1 * strength));
  context.fillStyle = gradient;
  const above = (u: number) => (lamp + 0.6 * (u - lamp)) * width;
  context.beginPath();
  context.moveTo(above(lit.u0), 0);
  context.lineTo(above(lit.u1), 0);
  context.lineTo(lit.u1 * width, height);
  context.lineTo(lit.u0 * width, height);
  context.closePath();
  context.fill();
}

/** Crystal, pn junction or bipolar transistor from contact to contact */
export function drawBar(paper: Paper, state: LayeredState) {
  const places = placesOf(state);
  within(paper, () => {
    drawRegions(paper, places);
    drawIons(paper, ionsInBar(state, places, paper));
    drawLight(paper, state, places);
    if (state.simulation === "junction") drawGlow(paper, state);
  });
}

export function drawOnBar(paper: Paper, { state, head }: View<LayeredState>) {
  const places = placesOf(state);
  if (state.simulation === "bipolar") drawLength(paper, state, places);
  for (const voltage of voltagesInBar(paper, state, places))
    drawVoltage(paper, voltage);
  drawOutline(paper);
  drawHead(paper, head);
}
