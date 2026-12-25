import type { Paper, Token } from "~/components/canvas/paper";
import type { BipolarState } from "~/lib/bipolar/state";

import { createSheet, drawEdges, drawHead, edgesOf } from "./sheet";
import { sampled, type View } from "./view";

const NARROWEST = 3;

/** ① to ④ as bands as wide as the currents are large, drawn for an emitter that injects, else mirrored */
export function drawCurrents(paper: Paper, view: View<BipolarState>) {
  const { state, head } = view;
  const { context, width: W, height: H, ink } = paper;
  const sheet = createSheet(paper, view);
  sheet.titleAbove("axis.currentWidth");
  sheet.titleBelow("axis.position");
  const { places } = sampled(state);
  drawEdges(paper, edgesOf(places));
  drawHead(paper, head);

  const { injected, back, recombined, other, isInverse } = state.shares;
  const base = places.regions[2];
  const [b0, b1] = isInverse
    ? [(1 - base.u1) * W, (1 - base.u0) * W]
    : [base.u0 * W, base.u1 * W];
  const middle = (b0 + b1) / 2;
  // One scale for all, or equal currents would look unequal.
  const scale = Math.min(
    (0.5 * H) / (injected + back + recombined || 1),
    (0.18 * H) / (Math.max(back, other) || 1),
  );
  const [t1, t2, t3, t4] = [injected, back, recombined, other].map((share) =>
    Math.max(NARROWEST, share * scale),
  );
  const M = 0.42 * H;
  const low = 0.8 * H;
  const half = (t1 + t3) / 2;
  const [left, right] = [middle - t3 / 2, middle + t3 / 2];
  const [major, minor]: Token[] =
    state.settings.type === "npn"
      ? ["kind-ue-border", "kind-pr-border"]
      : ["kind-pr-border", "kind-ue-border"];

  const band = (colour: Token, opacity: number, draw: () => void) => {
    context.fillStyle = ink(colour, opacity);
    context.beginPath();
    draw();
    context.closePath();
    context.fill();
  };
  context.save();
  if (isInverse) {
    context.translate(W, 0);
    context.scale(-1, 1);
  }
  // ① and ③ as far as the base, from there on ① alone
  band(major, 0.35, () => {
    const top = M - t1 / 2;
    context.moveTo(0, M - half);
    context.lineTo(b0, M - half);
    context.bezierCurveTo(middle, M - half, middle, top, b1, top);
    context.lineTo(W, top);
    context.lineTo(W, M + t1 / 2);
    context.lineTo(b0, M + t1 / 2);
    context.lineTo(b0, M + half);
    context.lineTo(0, M + half);
  });
  band("kind-s-border", 0.4, () => {
    const y = M + t1 / 2;
    context.moveTo(b0, y);
    context.bezierCurveTo(middle, y, left, 0.75 * H, left, H);
    context.lineTo(right, H);
    context.bezierCurveTo(right, 0.75 * H, middle + t3, y + t3, b0, M + half);
  });
  band(minor, 0.4, () => {
    const x = left - 4;
    context.moveTo(x - t2, H);
    context.bezierCurveTo(x - t2, 0.82 * H, 0.6 * b0, low, 0, low);
    context.lineTo(0, low + t2);
    context.bezierCurveTo(0.6 * b0, low + t2, x, 0.86 * H, x, H);
  });
  band("kind-tu-border", 0.4, () => {
    const x = b1 + 6;
    context.moveTo(x, H);
    context.bezierCurveTo(x, 0.85 * H, b1 + 30, low, W, low);
    context.lineTo(W, low + t4);
    context.bezierCurveTo(b1 + 30, low + t4, x + t4, 0.86 * H, x + t4, H);
  });
  context.restore();

  const [near, far] = isInverse
    ? (["right", "left"] as const)
    : (["left", "right"] as const);
  for (const [text, x, y, align] of [
    ["①", 8, Math.max(28, M - half - 6), near],
    ["②", 8, low - 6, near],
    ["③", middle + t3 + 14, 0.7 * H, "center"],
    ["④", W - 8, low - 6, far],
  ] as const)
    sheet.name(text, {
      style: "name",
      colour: "foreground",
      align,
      at: [{ x: isInverse ? W - x : x, y }],
    });
  sheet.writeTitles();
}
