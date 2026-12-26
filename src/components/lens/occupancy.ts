import { curve, segments } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { widthOf, write } from "~/components/canvas/text";
import type { CrystalState } from "~/lib/crystal/state";

import { scaleOver, type Sheet } from "./sheet";

export interface Inset {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const insetOf = ({ width, height }: Paper): Inset => ({
  left: 8,
  top: 8,
  width: Math.min(130, 0.2 * width),
  height: height - 16,
});

const STEPS = 80;

/** How the bands of a crystal are filled: f(W), and with the density of states n and p over W */
export function drawOccupancy(
  { paper, say }: Sheet,
  state: CrystalState,
  { left, top, width, height }: Inset,
) {
  const { context, ink } = paper;
  const { WL, WV, WFn } = state.profile([0]);
  const [Wg, WF] = [WL[0] - WV[0], WFn[0] - WV[0]];
  const kT = state.values.UT!;
  const scale = scaleOver(-0.35 * Wg - 0.1, 1.35 * Wg + 0.1, {
    top: top + 6,
    bottom: top + height - 6,
  });
  const [from, to] = [left + 8, left + width - 6];
  const full = to - 6;
  const f = (W: number) => 1 / (1 + Math.exp((W - WF) / kT));

  context.fillStyle = ink("card", 0.92);
  context.strokeStyle = ink("border");
  context.lineWidth = 1;
  context.setLineDash([]);
  context.beginPath();
  context.roundRect(left, top, width, height, 6);
  context.fill();
  context.stroke();

  /** Its own maximum fills most of the width: only the shape counts. */
  const filled = (
    edge: number,
    direction: 1 | -1,
    share: (W: number) => number,
    colour: "kind-ue-border" | "kind-pr-border",
  ) => {
    const W = Array.from(
      { length: STEPS + 1 },
      (_, i) => edge + ((direction * i) / STEPS) * 0.3 * Wg,
    );
    const densities = W.map((W) => Math.sqrt(Math.abs(W - edge)) * share(W));
    const largest = Math.max(...densities);
    if (!(largest > 0)) return;
    context.fillStyle = ink(colour, 0.5);
    context.beginPath();
    context.moveTo(from, scale.y(edge));
    for (const [i, density] of densities.entries())
      context.lineTo(
        from + (density / largest) * 0.9 * (width - 24),
        scale.y(W[i]),
      );
    context.lineTo(from, scale.y(W[STEPS]));
    context.closePath();
    context.fill();
  };
  if (state.case !== "insulator") {
    filled(Wg, 1, f, "kind-ue-border");
    filled(0, -1, (W) => 1 / (1 + Math.exp((WF - W) / kT)), "kind-pr-border");
  }

  segments(
    paper,
    [0, Wg].map((W) => [from, scale.y(W), to, scale.y(W)] as const),
    { colour: ink("foreground"), width: 1.5 },
  );
  segments(paper, [[from, scale.y(WF), to, scale.y(WF)]], {
    colour: ink("kind-s-border"),
    width: 1.5,
    dash: [4, 3],
  });
  const W = Float64Array.from(
    { length: 2 * STEPS + 1 },
    (_, i) => scale.from + (i / (2 * STEPS)) * (scale.to - scale.from),
  );
  curve(
    paper,
    { x: W.map((W) => from + f(W) * (full - from)), y: W.map(scale.y) },
    { colour: ink("muted-foreground"), width: 1 },
  );

  const halo = { ground: "card" } as const;
  const title = say("axis.occupancy");
  if (widthOf(paper, title, "title") <= width - 8)
    write(paper, title, {
      style: "title",
      plate: true,
      x: left + 4,
      y: top + 12,
    });
  else
    write(paper, "f", {
      style: "symbol",
      halo,
      x: left + width - 16,
      y: top + 16,
    });
  for (const [text, x, align] of [
    ["0", from + 2, "left"],
    ["1", full, "right"],
  ] as const)
    write(paper, text, {
      style: "number",
      halo,
      x,
      y: top + height - 4,
      align,
    });
}
