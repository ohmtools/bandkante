import type { Paper, Token } from "~/components/canvas/paper";
import { widthOf, write, type Written } from "~/components/canvas/text";
import type { MosfetState } from "~/lib/mosfet/state";
import { WELL } from "~/lib/places";
import { say } from "~/lib/texts";

import { drawHead, framed } from "./frame";
import { drawIons, gridOf, type Ion } from "./ions";
import { drawParticles } from "./particles";
import type { View } from "./view";

const NARROWEST_OXIDE = 2e-7;
const WIDEST_OXIDE = 20e-7;
const CHANNEL_STEPS = 40;
/** Left half of the pill with E_ox, which hangs over the gate */
const PILL = 66;

/** Where the parts of the picture lie, in px */
export function layoutOf(
  state: MosfetState,
  { width, height }: Pick<Paper, "width" | "height">,
) {
  const { settings, values } = state;
  const surface = height / 3;
  const depth = height - surface;
  const [left, right] = [WELL * width, (1 - WELL) * width];

  const sign = settings.type === "nfet" ? 1 : -1;
  const [atSource, atDrain] = Array.from(state.along([0, 1]).psi, (psi) =>
    Math.sqrt(Math.max(0, sign * psi) / 1.5),
  );
  const pull = Math.sqrt(Math.max(0, settings.UDS)) * Math.min(1, atDrain);
  const oxide =
    4 +
    (10 * (settings.dox - NARROWEST_OXIDE)) / (WIDEST_OXIDE - NARROWEST_OXIDE);
  const gate = Math.min(26, surface - oxide - 10);
  const { QK } = state.along(
    Float64Array.from(
      { length: CHANNEL_STEPS + 1 },
      (_, i) => i / CHANNEL_STEPS,
    ),
  );
  const contact = (from: number) => ({
    x: from * width,
    y: surface - 18,
    w: 0.12 * width,
    h: 18,
  });
  return {
    surface,
    depth,
    left,
    right,
    /** Depth of the depletion zone below source and drain, shares of `depth` */
    dS: 0.42 * atSource,
    dD: 0.42 * atDrain + 0.08 * pull,
    /** Depth of the channel at even places. By the charge: the density would bring it late. */
    channel: QK.map((charge) =>
      Math.min(14, (14 * Math.abs(charge)) / (1.5 * values.Cox)),
    ),
    oxide: { x: left - 4, y: surface - oxide, w: right - left + 8, h: oxide },
    gate: { x: left, y: surface - oxide - gate, w: right - left, h: gate },
    contacts: [contact(0.03), contact(0.85)],
    /** Where the channel ends before the drain, a share of its length */
    pinch:
      (values.a ?? 0) > 0 && state.pinchedOff > 0
        ? 1 - state.pinchedOff / settings.L
        : null,
  };
}

type Layout = ReturnType<typeof layoutOf>;

/** Of the impurities of the wells and those of the substrate */
const KINDS = {
  nfet: { well: "donor", substrate: "acceptor" },
  pfet: { well: "acceptor", substrate: "donor" },
} as const;

export function ionsInMosfet(
  { settings }: MosfetState,
  { surface, depth, left, right, dS, dD }: Layout,
  { width, height }: Pick<Paper, "width" | "height">,
): Ion[] {
  const { well, substrate } = KINDS[settings.type];
  return gridOf(width, surface + 9, height - 4).flatMap(({ x, rows }) =>
    rows.map((y): Ion => {
      const down = (y - surface) / depth;
      const isInWell = x < left ? down < 0.5 : x > right && down < 0.6;
      const share = (x - left) / (right - left);
      const isBare = share >= 0 && share <= 1 && down < dS + share * (dD - dS);
      return { x, y, kind: isInWell ? well : substrate, isBare };
    }),
  );
}

function drawZone(
  { context, width, ink }: Paper,
  { surface, depth, left, right, dS, dD }: Layout,
) {
  const at = (share: number, more = 0) => surface + share * depth + more;
  context.fillStyle = ink("background");
  context.beginPath();
  context.moveTo(0, surface);
  context.lineTo(0, at(0.5, 10));
  context.quadraticCurveTo(left + 10, at(0.55, 10), left + 20, at(dS));
  context.lineTo(right - 20, at(dD));
  context.quadraticCurveTo(right - 10, at(0.62, 14), width, at(0.6, 14));
  context.lineTo(width, surface);
  context.closePath();
  context.fill();
}

function drawWells(
  { context, width, ink }: Paper,
  { surface, depth, left, right }: Layout,
  colour: Token,
) {
  context.fillStyle = ink(colour);
  for (const [edge, side, out, handle, end] of [
    [0, left, 1, 0.48, 0.5],
    [width, right, -1, 0.58, 0.6],
  ]) {
    context.beginPath();
    context.moveTo(edge, surface);
    context.lineTo(side + 8 * out, surface);
    context.quadraticCurveTo(
      side + 6 * out,
      surface + handle * depth,
      edge,
      surface + end * depth,
    );
    context.closePath();
    context.fill();
  }
}

function drawChannel(
  { context, ink }: Paper,
  { surface, left, right, channel }: Layout,
  colour: Token,
) {
  context.fillStyle = ink(colour, 0.55);
  context.beginPath();
  context.moveTo(left, surface);
  channel.forEach((deep, i) =>
    context.lineTo(left + (i / CHANNEL_STEPS) * (right - left), surface + deep),
  );
  context.lineTo(right, surface);
  context.closePath();
  context.fill();
}

function drawGate({ context, ink }: Paper, { oxide, gate, contacts }: Layout) {
  context.fillStyle = ink("card");
  context.strokeStyle = ink("ring");
  context.lineWidth = 1;
  context.setLineDash([]);
  context.fillRect(oxide.x, oxide.y, oxide.w, oxide.h);
  context.strokeRect(oxide.x, oxide.y, oxide.w, oxide.h);
  context.fillStyle = ink("ring", 0.55);
  for (const { x, y, w, h } of [gate, ...contacts])
    if (h > 0) context.fillRect(x, y, w, h);
}

/** Over the carriers: between them one could not read the names. */
function drawNames(
  paper: Paper,
  { state, language }: View<MosfetState>,
  { surface, depth, gate, contacts }: Layout,
) {
  const { width, height } = paper;
  const isN = state.settings.type === "nfet";
  const [well, substrate]: Token[] = isN
    ? ["kind-ue", "kind-pr"]
    : ["kind-pr", "kind-ue"];
  const name = (text: string, at: Omit<Written, "style" | "colour">) =>
    write(paper, text, { style: "name", colour: "foreground", ...at });

  for (const [i, key] of (["source", "drain"] as const).entries()) {
    const { x, y, w, h } = contacts[i];
    const text = say(language, key);
    if (widthOf(paper, text, "name") + 12 <= w)
      name(text, {
        x: x + w / 2,
        y: y + h / 2,
        align: "center",
        isMiddle: true,
      });
  }
  const text = say(language, "gate");
  const end = gate.x + 8 + widthOf(paper, text, "name");
  if (gate.h >= 14 && end <= width / 2 - PILL - 8)
    name(text, { x: gate.x + 8, y: gate.y + gate.h / 2, isMiddle: true });

  const inWell = {
    isMiddle: true,
    halo: { ground: well, opacity: 1 },
  } as const;
  const strong = isN ? "n⁺" : "p⁺";
  name(strong, { x: 0.1 * width, y: surface + 0.25 * depth, ...inWell });
  name(strong, {
    x: 0.9 * width,
    y: surface + 0.3 * depth,
    align: "right",
    ...inWell,
  });
  name(say(language, isN ? "pSubstrate" : "nSubstrate"), {
    x: width - 10.5,
    y: height - 8.5,
    align: "right",
    halo: { ground: substrate, opacity: 1 },
  });
}

function drawPinch(
  { context, ink }: Paper,
  { surface, left, right, pinch }: Layout,
) {
  if (pinch === null) return;
  context.fillStyle = ink("foreground");
  context.beginPath();
  context.arc(left + pinch * (right - left), surface + 2, 2.5, 0, 2 * Math.PI);
  context.fill();
}

/** Cut from the source to the drain, the surface of the semiconductor at a third of the height */
export function drawMosfet(paper: Paper, view: View<MosfetState>) {
  const { state, particles, head } = view;
  const { context, width, height, ink } = paper;
  const layout = layoutOf(state, paper);
  const { surface, oxide } = layout;
  const [well, substrate, carrier]: Token[] =
    state.settings.type === "nfet"
      ? ["kind-ue", "kind-pr", "kind-ue-border"]
      : ["kind-pr", "kind-ue", "kind-pr-border"];
  framed(paper, () => {
    context.fillStyle = ink(substrate);
    context.fillRect(0, surface, width, height - surface);
    drawZone(paper, layout);
    drawIons(paper, ionsInMosfet(state, layout, paper));
    drawWells(paper, layout, well);
    drawChannel(paper, layout, carrier);
    drawGate(paper, layout);
    drawParticles(paper, particles);
    drawNames(paper, view, layout);
    drawPinch(paper, layout);
  });
  drawHead(paper, head, Math.max(0, oxide.y - 30));
}
