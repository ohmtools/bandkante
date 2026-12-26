import { subscripts } from "~/lib/subscripts";

import type { Paper, Token } from "./paper";

const SANS = '"Geist Variable", system-ui, sans-serif';
const STYLES = {
  number: {
    size: 12,
    font: '"Geist Mono Variable", ui-monospace, monospace',
    colour: "hour",
  },
  name: { size: 12, font: SANS, weight: "500 ", colour: "muted-foreground" },
  title: { size: 11, font: SANS, colour: "muted-foreground" },
  symbol: {
    size: 13,
    font: 'KaTeX_Math, "Times New Roman", serif',
    weight: "italic ",
    colour: "muted-foreground",
  },
} as const satisfies Record<
  string,
  { size: number; font: string; weight?: string; colour: Token }
>;

/** Numbers at ticks, names of parts, titles of axes, symbols of quantities */
export type Style = keyof typeof STYLES;

export function fontOf(style: Style, size: number = STYLES[style].size) {
  const { font, weight = "" }: { font: string; weight?: string } =
    STYLES[style];
  return `${weight}${size}px ${font}`;
}

/** Space that a text takes */
export interface Box {
  left: number;
  right: number;
  /** Its base line */
  y: number;
}

export interface Written {
  style: Style;
  x: number;
  y: number;
  /** Which side of the text stands at x */
  align?: "left" | "center" | "right";
  colour?: Token;
  size?: number;
  /** Instead of the base line the middle of the letters stands at y. */
  isMiddle?: boolean;
  /** An edge around the letters in the colour of the ground, for texts that lines cross */
  halo?: { ground: Token; opacity?: number };
  /** The ground shines through behind the whole text. */
  plate?: boolean;
}

interface Part {
  text: string;
  font: string;
  x: number;
  lower: number;
}

/** `W_L` with a small L: its parts from x = 0 on, and how wide all of it is */
function measured(
  { context }: Paper,
  text: string,
  style: Style,
  size: number,
) {
  const parts: Part[] = [];
  let x = 0;
  for (const part of subscripts(text)) {
    const isLowered = typeof part !== "string";
    // Slanted letters lean over what follows them.
    if (isLowered && style === "symbol") x += 1;
    const one = {
      text: isLowered ? part.lowered : part,
      font: isLowered
        ? `${Math.round(0.8 * size)}px ${SANS}`
        : fontOf(style, size),
      x,
      lower: isLowered ? Math.round(0.3 * size) : 0,
    };
    context.font = one.font;
    x += context.measureText(one.text).width;
    parts.push(one);
  }
  return { parts, width: x };
}

type Measured = ReturnType<typeof measured>;
const known = new WeakMap<Paper, Map<string, Measured>>();

/** To set a font may lay out the whole page: each text is measured once for a paper. */
function partsOf(
  paper: Paper,
  text: string,
  style: Style,
  size: number = STYLES[style].size,
) {
  let texts = known.get(paper);
  if (!texts) known.set(paper, (texts = new Map<string, Measured>()));
  const key = `${style} ${size} ${text}`;
  let parts = texts.get(key);
  if (!parts) texts.set(key, (parts = measured(paper, text, style, size)));
  return parts;
}

export const widthOf = (
  paper: Paper,
  text: string,
  style: Style,
  size?: number,
) => partsOf(paper, text, style, size).width;

/** Writes a text; `_` lowers what follows it. */
export function write(paper: Paper, text: string, written: Written): Box {
  const { context, ink } = paper;
  const { style, x, y, align = "left", halo } = written;
  const { parts, width } = partsOf(paper, text, style, written.size);
  const left = x - { left: 0, center: width / 2, right: width }[align];
  const box = { left, right: left + width, y };

  if (written.plate) {
    context.fillStyle = ink("card", 0.8);
    context.fillRect(left - 2, y - 10, width + 4, style === "number" ? 13 : 14);
  }
  context.textAlign = "left";
  context.textBaseline = written.isMiddle ? "middle" : "alphabetic";
  if (halo) {
    context.strokeStyle = ink(halo.ground, halo.opacity ?? 0.85);
    context.lineWidth = 3;
    context.lineJoin = "round";
    context.setLineDash([]);
  }
  context.fillStyle = ink(written.colour ?? STYLES[style].colour);
  // All edges first: none may cover a letter.
  for (const isEdge of halo ? [true, false] : [false])
    for (const part of parts) {
      context.font = part.font;
      const at = [part.text, left + part.x, y + part.lower] as const;
      if (isEdge) context.strokeText(...at);
      else context.fillText(...at);
    }
  return box;
}

/** The title of an axis; without room for the whole, only what stands before its first comma */
export function writeTitle(
  paper: Paper,
  text: string,
  { room = Infinity, ...at }: Omit<Written, "style"> & { room?: number },
) {
  const fits = widthOf(paper, text, "title") <= room;
  return write(paper, fits ? text : text.split(",")[0], {
    style: "title",
    plate: true,
    ...at,
  });
}
