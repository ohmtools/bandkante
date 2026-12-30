import type { Paper } from "./paper";

export interface Ink {
  colour: string;
  /** 1 if not said */
  width?: number;
  dash?: readonly number[];
}

/** Stands on half pixels, or a line of 1 px would be two pale ones. */
export const sharp = (at: number) => Math.round(at) + 0.5;

function setInk({ context }: Paper, { colour, width = 1, dash = [] }: Ink) {
  context.strokeStyle = colour;
  context.lineWidth = width;
  context.setLineDash(dash as number[]);
}

/** Straight lines from [x, y] to [x, y] */
export function segments(
  paper: Paper,
  lines: readonly (readonly [number, number, number, number])[],
  ink: Ink,
) {
  if (lines.length === 0) return;
  const { context } = paper;
  setInk(paper, ink);
  context.beginPath();
  for (const [x0, y0, x1, y1] of lines) {
    context.moveTo(x0, y0);
    context.lineTo(x1, y1);
  }
  context.stroke();
}

/** Of an arrow that ends at a point: `way` px long, half of it and a bit wide */
export function tip(
  { context }: Paper,
  at: { x: number; y: number },
  way: { x: number; y: number },
  colour: string,
) {
  const [x, y] = [at.x - way.x, at.y - way.y];
  const [aside, down] = [0.6 * way.y, 0.6 * way.x];
  context.fillStyle = colour;
  context.beginPath();
  context.moveTo(at.x, at.y);
  context.lineTo(x + aside, y - down);
  context.lineTo(x - aside, y + down);
  context.closePath();
  context.fill();
}

/** Points in px, in their order; NaN is a gap. */
export interface Way {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
}

function follow({ context }: Paper, { x, y }: Way) {
  let isOpen = false;
  for (let i = 0; i < x.length; i++) {
    const isThere = !Number.isNaN(y[i]);
    if (isThere && isOpen) context.lineTo(x[i], y[i]);
    else if (isThere) context.moveTo(x[i], y[i]);
    isOpen = isThere;
  }
}

export function curve(paper: Paper, way: Way, ink: Ink) {
  const { context } = paper;
  setInk(paper, { width: 2, ...ink });
  context.beginPath();
  follow(paper, way);
  context.stroke();
}

/** Between a line without gaps and a level */
export function areaTo(paper: Paper, way: Way, level: number, colour: string) {
  const { context } = paper;
  const { x } = way;
  context.fillStyle = colour;
  context.beginPath();
  follow(paper, way);
  context.lineTo(x[x.length - 1], level);
  context.lineTo(x[0], level);
  context.closePath();
  context.fill();
}
