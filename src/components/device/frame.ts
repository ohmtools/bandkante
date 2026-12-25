import type { Paper } from "~/components/canvas/paper";
import { segments } from "~/components/canvas/lines";

const CORNERS = 10;

const outline = ({ context, width, height }: Paper) => {
  context.beginPath();
  context.roundRect(0.5, 0.5, width - 1, height - 1, CORNERS);
};

/** Draws inside the rounded edge of the device */
export function within(paper: Paper, draw: () => void) {
  const { context } = paper;
  context.save();
  outline(paper);
  context.clip();
  draw();
  context.restore();
}

export function drawOutline(paper: Paper) {
  const { context, ink } = paper;
  context.strokeStyle = ink("ring");
  context.lineWidth = 1;
  context.setLineDash([]);
  outline(paper);
  context.stroke();
}

/** Read head or cut */
export const drawHead = (paper: Paper, u: number | null, top = 0) => {
  if (u === null) return;
  const x = u * paper.width;
  segments(paper, [[x, top, x, paper.height]], {
    colour: paper.ink("accent-red"),
    width: 2,
  });
};
