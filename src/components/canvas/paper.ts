import type { Colour as ShadowColour } from "~/lib/shadows";

/** Colours of `colors.css` that pictures use */
export const TOKENS = [
  "background",
  "foreground",
  "card",
  "muted",
  "muted-foreground",
  "border",
  "ring",
  "accent-red",
  "warning",
  "grid",
  "hour",
  "kind-ue",
  "kind-ue-border",
  "kind-pr",
  "kind-pr-border",
  "kind-s-border",
  "kind-tu-border",
  "kind-wf-border",
] as const;

export type Token = (typeof TOKENS)[number];

export const SHADOW_TOKENS: Readonly<Record<ShadowColour, Token>> = {
  grey: "ring",
  teal: "kind-tu-border",
  lime: "kind-wf-border",
  amber: "warning",
  violet: "kind-s-border",
  blue: "kind-ue-border",
  orange: "kind-pr-border",
};

/** What a picture is drawn on, measured in CSS px */
export interface Paper {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Pixels of the screen for each CSS px */
  density: number;
  /** For `fillStyle` and `strokeStyle` */
  ink: (token: Token, opacity?: number) => string;
}

/** Clears the paper, which has whole pixels of the screen: else the browser would blur it. */
export function begin({ context, width, height, density }: Paper) {
  const { canvas } = context;
  const [across, down] = [
    Math.round(width * density),
    Math.round(height * density),
  ];
  if (canvas.width !== across || canvas.height !== down) {
    canvas.width = across;
    canvas.height = down;
    canvas.style.width = `${across / density}px`;
    canvas.style.height = `${down / density}px`;
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, across, down);
  context.setTransform(density, 0, 0, density, 0, 0);
  context.lineJoin = "round";
}
