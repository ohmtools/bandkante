import type { Paper } from "~/components/canvas/paper";
import type { Carrier, Flash } from "~/lib/particles";

const ROUND = 2 * Math.PI;

/** An electron is a dot, a hole a ring. */
export function drawCarrier(
  { context, ink }: Paper,
  { kind, opacity }: Pick<Carrier, "kind" | "opacity">,
  x: number,
  y: number,
  size = 8,
) {
  const before = context.globalAlpha;
  context.globalAlpha = before * opacity;
  context.beginPath();
  if (kind === "electron") {
    context.fillStyle = ink("kind-ue-border");
    context.arc(x, y, size / 2, 0, ROUND);
    context.fill();
  } else {
    const line = size / 4;
    context.strokeStyle = ink("kind-pr-border");
    context.lineWidth = line;
    context.setLineDash([]);
    context.arc(x, y, (size - line) / 2, 0, ROUND);
    context.stroke();
  }
  context.globalAlpha = before;
}

/** A pair comes into being or recombines: a circle that grows and fades. */
export function drawFlash(
  { context, ink }: Paper,
  { kind, age, opacity }: Pick<Flash, "kind" | "age" | "opacity">,
  x: number,
  y: number,
) {
  const before = context.globalAlpha;
  const strength = before * opacity * (1 - age);
  const colour = ink(kind === "generation" ? "warning" : "kind-s-border");
  const radius = 4 + 7 * age;
  context.setLineDash([]);
  context.lineWidth = 1.25;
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
