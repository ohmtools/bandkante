import type { Paper, Token } from "~/components/canvas/paper";
import { type Places, placesOf } from "~/lib/places";
import type { Region } from "~/lib/profile";

import type { LayeredState } from "../lens/view";
import { drawLength } from "./diffusion";
import { drawHead, framed } from "./frame";
import { drawGlow } from "./glow";
import { drawIons, ionsInBar } from "./ions";
import { drawParticles } from "./particles";
import type { View } from "./view";

/** The depletion zone shows the page, so that its ions stand out. */
const FILLS: Readonly<Record<Region["kind"], [Token, number?] | null>> = {
  p: ["kind-pr"],
  n: ["kind-ue"],
  intrinsic: ["muted"],
  insulator: ["muted"],
  metal: ["ring", 0.45],
  depletion: null,
};

export function drawRegions(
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
  const { light } = state.settings as { light: number };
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
export function drawBar(paper: Paper, view: View<LayeredState>) {
  const { state, particles, head } = view;
  const places = placesOf(state);
  framed(paper, () => {
    drawRegions(paper, places);
    drawIons(paper, ionsInBar(state, places, paper));
    drawLight(paper, state, places);
    if (state.simulation === "junction") drawGlow(paper, state);
    drawParticles(paper, particles);
    if (state.simulation === "bipolar") drawLength(paper, state, places);
  });
  drawHead(paper, head);
}
