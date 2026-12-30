import type { Paper } from "~/components/canvas/paper";
import { clamp } from "~/lib/clamp";
import type { Carrier, Flash } from "~/lib/particles";

const ROUND = 2 * Math.PI;

/** On a small device they are smaller, too, px. */
export const sizeOn = ({ width, height }: Pick<Paper, "width" | "height">) =>
  clamp(Math.sqrt(width * height) / 100, 3.5, 4.5);

/** An electron is a dot, a hole a ring. Each has its own path: one with many hundreds takes longer to fill. */
export function drawCarriers<
  Dot extends Pick<Carrier, "kind" | "opacity" | "tremble">,
>(
  { context, ink }: Paper,
  carriers: readonly Dot[],
  size: number,
  placeOf: (carrier: Dot) => { x: number; y: number },
) {
  const before = context.globalAlpha;
  context.fillStyle = ink("kind-ue-border");
  context.strokeStyle = ink("kind-pr-border");
  // A thinner one would be pale where a pixel is as large.
  context.lineWidth = Math.max(1.2, size / 3.5);
  context.setLineDash([]);
  const radius = { electron: size / 2, hole: (size - context.lineWidth) / 2 };
  for (const carrier of carriers) {
    const { x, y } = placeOf(carrier);
    if (Number.isNaN(y)) continue;
    const { tremble = { x: 0, y: 0 } } = carrier;
    context.globalAlpha = before * carrier.opacity;
    context.beginPath();
    context.arc(
      x + (tremble.x * size) / 2,
      y + (tremble.y * size) / 2,
      radius[carrier.kind],
      0,
      ROUND,
    );
    if (carrier.kind === "electron") context.fill();
    else context.stroke();
  }
  context.globalAlpha = before;
}

/** A pair comes into being or recombines: a circle that grows and fades. */
export function drawFlash(
  { context, ink }: Paper,
  { kind, age, opacity }: Pick<Flash, "kind" | "age" | "opacity">,
  x: number,
  y: number,
  size: number,
) {
  const before = context.globalAlpha;
  const strength = before * opacity * (1 - age);
  const colour = ink(kind === "generation" ? "warning" : "kind-s-border");
  const radius = size * (0.5 + age);
  context.setLineDash([]);
  context.lineWidth = 1;
  context.strokeStyle = colour;
  context.fillStyle = colour;
  context.globalAlpha = 0.8 * strength;
  context.beginPath();
  context.arc(x, y, radius, 0, ROUND);
  context.stroke();
  context.globalAlpha = 0.25 * strength;
  context.beginPath();
  context.arc(x, y, 0.6 * radius, 0, ROUND);
  context.fill();
  context.globalAlpha = before;
}
