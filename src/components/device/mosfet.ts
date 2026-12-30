import type { Paper, Token } from "~/components/canvas/paper";
import { widthOf, write, type Written } from "~/components/canvas/text";
import { isMirrored } from "~/lib/mirror";
import type { MosfetState } from "~/lib/mosfet/state";
import { WELL } from "~/lib/places";
import { QUANTITIES } from "~/lib/quantities";
import { say } from "~/lib/texts";

import { placeOfCut } from "./cut";
import { drawHead, drawOutline, within } from "./frame";
import { drawIons, gridOf, type Ion } from "./ions";
import type { View } from "./view";
import { barrierName, drawVoltage, type Voltage } from "./voltages";

const NARROWEST_OXIDE = 2e-7;
const WIDEST_OXIDE = 20e-7;
const CHANNEL_STEPS = 40;
/** Left half of the pill with E_ox, which hangs over the gate */
const PILL = 66;
/** Thinner a depletion zone under the gate has no room for its voltage, px. */
const LEAST_ZONE = 16;
/** The same for the substrate and the voltages at source and drain, px */
const LEAST_BELOW = 110;
/** So far their arrows begin in the well, and all end in the substrate, px */
const INTO_WELL = 8;
const INTO_SUBSTRATE = 6;

type Point = readonly [x: number, y: number];
/** Quadratic: from the first point towards the second and on to the third */
type Curve = readonly [Point, Point, Point];

/** How deep a curve lies at x. On its way x goes in one direction only. */
function depthOn([[x0, y0], [x1, y1], [x2, y2]]: Curve, x: number) {
  const [a, b, c] = [x0 - 2 * x1 + x2, 2 * (x1 - x0), x0 - x];
  const t =
    (-2 * c) / (b + Math.sign(b) * Math.sqrt(Math.max(0, b * b - 4 * a * c)));
  return (1 - t) ** 2 * y0 + 2 * t * (1 - t) * y1 + t ** 2 * y2;
}

/** Where the parts lie that no voltage moves, and the end of the channel, in px */
function partsOf(
  { settings, values, pinchedOff }: MosfetState,
  { width, height }: Pick<Paper, "width" | "height">,
) {
  const surface = height / 3;
  const [left, right] = [WELL * width, (1 - WELL) * width];
  const oxide =
    4 +
    (10 * (settings.dox - NARROWEST_OXIDE)) / (WIDEST_OXIDE - NARROWEST_OXIDE);
  const gate = Math.min(26, surface - oxide - 10);
  const contact = (from: number) => ({
    x: from * width,
    y: surface - 18,
    w: 0.12 * width,
    h: 18,
  });
  return {
    surface,
    left,
    right,
    /** Height of the names of the wells */
    names: surface + 0.25 * (height - surface),
    oxide: { x: left - 4, y: surface - oxide, w: right - left + 8, h: oxide },
    gate: { x: left, y: surface - oxide - gate, w: right - left, h: gate },
    contacts: [contact(0.03), contact(0.85)],
    /** Where the channel ends before the drain, a share of its length */
    pinch:
      (values.a ?? 0) > 0 && pinchedOff > 0
        ? 1 - pinchedOff / settings.L
        : null,
  };
}

type Parts = ReturnType<typeof partsOf>;

/** Where everything lies, in px */
export function layoutOf(
  state: MosfetState,
  paper: Pick<Paper, "width" | "height">,
) {
  const { settings, values } = state;
  const { width, height } = paper;
  const parts = partsOf(state, paper);
  const { surface, left, right } = parts;
  const depth = height - surface;

  /** A zone gets shallower with the doping, but by so little that it stays in the picture (p. 321). */
  const byDoping = (settings.NA / 1e17) ** -0.1;
  const [atSource, atDrain] = state
    .along([0, 1])
    .zone.map((deep) => 2.99e4 * deep * (settings.NA / 1e17) ** 0.4);
  /** The more, the more its diode is blocked (p. 266, 301) */
  const widerBy = (share: number, blocked: number) =>
    share * Math.sqrt(Math.max(0, blocked)) * byDoping;
  const { QK } = state.along(
    Float64Array.from(
      { length: CHANNEL_STEPS + 1 },
      (_, i) => i / CHANNEL_STEPS,
    ),
  );
  /** Depth of the depletion zone at the ends of the gate, shares of `depth` */
  const [dS, dD] = [
    atSource,
    atDrain + widerBy(0.08, settings.UDS) * Math.min(1, atDrain / 0.42),
  ];
  /** The same below source and drain, from their lower edges on */
  const belowSource = widerBy(0.04, -settings.UBS);
  const belowDrain = widerBy(0.04, settings.UDS - settings.UBS);
  const gap = 10 * byDoping;
  const down = (share: number, more = 0) => surface + share * depth + more;
  return {
    ...parts,
    dS,
    dD,
    /** Lower edges of the n⁺ regions, from the surface to the edge of the device */
    wells: [
      [
        [left + 8, surface],
        [left + 6, down(0.48)],
        [0, down(0.5)],
      ],
      [
        [right - 8, surface],
        [right - 6, down(0.48)],
        [width, down(0.5)],
      ],
    ] as const satisfies Curve[],
    /** Lower edge of the depletion zone around them; between the two it is straight. */
    zone: [
      [
        [0, down(0.5 + belowSource, gap)],
        [left + 10, down(0.55 + belowSource, gap)],
        [left + 20, down(dS)],
      ],
      [
        [right - 20, down(dD)],
        [right - 10, down(0.55 + belowDrain, gap)],
        [width, down(0.5 + belowDrain, gap)],
      ],
    ] as const satisfies Curve[],
    /** Depth of the channel at even places. By the charge: the density would bring it late. */
    channel: QK.map((charge) =>
      Math.min(14, (14 * Math.abs(charge)) / (1.5 * values.Cox)),
    ),
  };
}

type Layout = ReturnType<typeof layoutOf>;

const curveTo = (
  context: Paper["context"],
  [[handleX, handleY], [x, y]]: readonly [Point, Point],
) => context.quadraticCurveTo(handleX, handleY, x, y);

const N = {
  ion: "donor",
  colour: "kind-ue",
  carriers: "kind-ue-border",
  asWell: "n⁺",
  asSubstrate: "nSubstrate",
} as const;
const P = {
  ion: "acceptor",
  colour: "kind-pr",
  carriers: "kind-pr-border",
  asWell: "p⁺",
  asSubstrate: "pSubstrate",
} as const;
/** Kinds of the wells, which is that of the channel, too, and of the substrate */
const KINDS = { nfet: [N, P], pfet: [P, N] } as const;

/** Lower edge of the depletion zone at x */
function zoneAt({ zone }: Pick<Layout, "zone">, x: number) {
  const [[, , from], [to]] = zone;
  if (x < from[0]) return depthOn(zone[0], x);
  if (x > to[0]) return depthOn(zone[1], x);
  return from[1] + ((x - from[0]) / (to[0] - from[0])) * (to[1] - from[1]);
}

/** From the surface at the cut down into the substrate, and between it and source and drain from n to p; each where its name has room */
function voltagesInMosfet(
  paper: Paper,
  { settings }: MosfetState,
  layout: Layout,
): Voltage[] {
  const { width, height } = paper;
  const { surface, wells } = layout;
  const down = (name: string, x: number, top: number, side: 1 | -1) => {
    const bottom = zoneAt(layout, x);
    return {
      name,
      from: [x, top],
      to: [x, bottom + INTO_SUBSTRATE],
      at: {
        x: side > 0 ? x + 8 : x - 8 - widthOf(paper, name, "symbol"),
        y: (top + bottom + INTO_SUBSTRATE) / 2 + 4,
      },
    } as const satisfies Voltage;
  };
  const side = settings.cut > 0.5 ? -1 : 1;
  const x = placeOfCut(settings.cut) * width + 10 * side;
  const under = zoneAt(layout, x);
  const outside = [
    ["U_BS", 0.03 * width, wells[0], 1],
    ["U_BD", 0.97 * width, wells[1], -1],
  ] as const;
  return [
    ...(under - surface >= LEAST_ZONE
      ? [down(QUANTITIES.psis.text, x, surface, side)]
      : []),
    ...outside.flatMap(([U, x, well, side]) => {
      const name = barrierName("U_D", U, settings);
      const fits =
        widthOf(paper, name, "symbol") + 12 <= WELL * width - 0.03 * width &&
        height - surface >= LEAST_BELOW;
      if (!fits) return [];
      const voltage = down(name, x, depthOn(well, x) - INTO_WELL, side);
      const { from, to } = voltage;
      return isMirrored(settings)
        ? [{ ...voltage, from: to, to: from }]
        : voltage;
    }),
  ];
}

export function ionsInMosfet(
  { settings }: MosfetState,
  layout: Layout,
  { width, height }: Pick<Paper, "width" | "height">,
): Ion[] {
  const { surface, wells } = layout;
  const [inWells, inSubstrate] = KINDS[settings.type];
  const [source, drain] = wells;
  const wellAt = (x: number) => {
    if (x < source[0][0]) return depthOn(source, x);
    return x > drain[0][0] ? depthOn(drain, x) : surface;
  };
  return gridOf(width, surface + 9, height - 4).flatMap(({ x, rows }) => {
    const [well, zone] = [wellAt(x), zoneAt(layout, x)];
    return rows.map((y): Ion => {
      const isInWell = y < well;
      return {
        x,
        y,
        kind: (isInWell ? inWells : inSubstrate).ion,
        isBare: !isInWell && y < zone,
      };
    });
  });
}

function drawZone({ context, width, ink }: Paper, { surface, zone }: Layout) {
  const [[start, ...left], [below, ...right]] = zone;
  context.fillStyle = ink("background");
  context.beginPath();
  context.moveTo(0, surface);
  context.lineTo(...start);
  curveTo(context, left);
  context.lineTo(...below);
  curveTo(context, right);
  context.lineTo(width, surface);
  context.closePath();
  context.fill();
}

function drawWells(
  { context, ink }: Paper,
  { surface, wells }: Layout,
  colour: Token,
) {
  context.fillStyle = ink(colour);
  for (const [start, ...rest] of wells) {
    context.beginPath();
    context.moveTo(rest[1][0], surface);
    context.lineTo(...start);
    curveTo(context, rest);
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

function drawGate({ context, ink }: Paper, { oxide, gate, contacts }: Parts) {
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
  { gate, contacts, names }: Parts,
) {
  const { width, height } = paper;
  const [well, substrate] = KINDS[state.settings.type];
  const name = (text: string, at: Omit<Written, "style" | "colour">) =>
    write(paper, text, { style: "name", colour: "foreground", ...at });

  for (const [i, key] of (["source", "drain"] as const).entries()) {
    const { x, y, w, h } = contacts[i];
    const text = say(language, key);
    if (widthOf(paper, text, "name") + 6 <= w)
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
    halo: { ground: well.colour, opacity: 1 },
  } as const;
  name(well.asWell, { x: 0.1 * width, y: names, ...inWell });
  name(well.asWell, {
    x: 0.9 * width,
    y: names,
    align: "right",
    ...inWell,
  });
  name(say(language, substrate.asSubstrate), {
    x: width - 10.5,
    y: height - 8.5,
    align: "right",
    halo: { ground: substrate.colour, opacity: 1 },
  });
}

function drawPinch(
  { context, ink }: Paper,
  { surface, left, right, pinch }: Parts,
) {
  if (pinch === null) return;
  context.fillStyle = ink("foreground");
  context.beginPath();
  context.arc(left + pinch * (right - left), surface + 2, 2.5, 0, 2 * Math.PI);
  context.fill();
}

/** Cut from the source to the drain, the surface of the semiconductor at a third of the height */
export function drawMosfet(paper: Paper, state: MosfetState) {
  const { context, width, height, ink } = paper;
  const layout = layoutOf(state, paper);
  const { surface } = layout;
  const [well, substrate] = KINDS[state.settings.type];
  within(paper, () => {
    context.fillStyle = ink(substrate.colour);
    context.fillRect(0, surface, width, height - surface);
    drawZone(paper, layout);
    drawWells(paper, layout, well.colour);
    drawIons(paper, ionsInMosfet(state, layout, paper));
    drawChannel(paper, layout, well.carriers);
    drawGate(paper, layout);
  });
}

export function drawOnMosfet(paper: Paper, view: View<MosfetState>) {
  const { context, width, ink } = paper;
  const parts = layoutOf(view.state, paper);
  for (const voltage of voltagesInMosfet(paper, view.state, parts))
    drawVoltage(paper, voltage);
  drawNames(paper, view, parts);
  drawPinch(paper, parts);
  drawOutline(paper);
  const { head } = view;
  if (head === null) return;
  const { gate } = parts;
  // Held by its dot in the gate
  const top = gate.y + gate.h / 2;
  drawHead(paper, head, top);
  context.fillStyle = ink("accent-red");
  context.beginPath();
  context.arc(head * width, top, 4, 0, 2 * Math.PI);
  context.fill();
}
