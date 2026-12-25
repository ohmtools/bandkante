import type { Paper, Token } from "~/components/canvas/paper";
import { givesLight } from "~/lib/junction/cases";
import type { JunctionState } from "~/lib/junction/state";
import { JUNCTION } from "~/lib/places";

/** What recombination gives: light in the colour of its material, or heat */
export function glowOf(
  { settings, glow }: JunctionState,
  height: number,
): {
  colour: Token;
  radius: number;
  opacity: number;
  isHeat: boolean;
} | null {
  if (!(glow > 0)) return null;
  const isHeat = !givesLight(settings);
  if (isHeat)
    return {
      colour: "warning",
      radius: 0.35 * height,
      opacity: Math.min(0.25, 0.4 * glow),
      isHeat,
    };
  return {
    colour: settings.material === "GaAs" ? "accent-red" : "kind-s-border",
    radius: 0.7 * height,
    opacity: Math.min(0.7, glow),
    isHeat,
  };
}

const WAVES = [-1, 0, 1];

export function drawGlow(paper: Paper, state: JunctionState) {
  const { context, width, height, ink } = paper;
  const glow = glowOf(state, height);
  if (!glow) return;
  const { colour, radius, opacity } = glow;
  const [x, y] = [JUNCTION * width, height / 2];
  const gradient = context.createRadialGradient(x, y, 2, x, y, radius);
  gradient.addColorStop(0, ink(colour, opacity));
  gradient.addColorStop(1, ink(colour, 0));
  context.fillStyle = gradient;
  context.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  if (!glow.isHeat) return;

  context.strokeStyle = ink(colour, opacity);
  context.lineWidth = 1.5;
  context.setLineDash([]);
  context.beginPath();
  const [bottom, top] = [0.85 * height, 0.15 * height];
  for (const k of WAVES)
    for (let at = bottom; at >= top; at -= 2) {
      const beside = x + 14 * k + 3 * Math.sin(at / 9);
      if (at === bottom) context.moveTo(beside, at);
      else context.lineTo(beside, at);
    }
  context.stroke();
}
