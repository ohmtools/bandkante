import type { Paper, Token } from "~/components/canvas/paper";
import type { BipolarState } from "~/lib/bipolar/state";

import { drawHead } from "../device/frame";
import { createSheet, drawEdges, edgesOf } from "./sheet";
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
  /** From a side to the lower edge, the upper end to the outer place: the other way round it would cross itself. */
  const turned = (
    colour: Token,
    from: { x: number; handle: number; upper: number; lower: number },
    to: { outer: number; inner: number },
  ) =>
    band(colour, 0.4, () => {
      const { x, handle, upper, lower } = from;
      const { outer, inner } = to;
      const above = (y: number) => H - 0.8 * (H - y);
      context.moveTo(x, upper);
      context.bezierCurveTo(handle, upper, outer, above(upper), outer, H);
      context.lineTo(inner, H);
      context.bezierCurveTo(inner, above(lower), handle, lower, x, lower);
    });
  // ① and ③ as far as the base, from there on ① alone
  band(major, 0.35, () => {
    context.moveTo(0, M - half);
    context.lineTo(W, M - half);
    context.lineTo(W, M - half + t1);
    context.lineTo(b0, M - half + t1);
    context.lineTo(b0, M + half);
    context.lineTo(0, M + half);
  });
  turned(
    "kind-s-border",
    {
      x: b0,
      handle: Math.max(b0, left),
      upper: M - half + t1,
      lower: M + half,
    },
    { outer: right, inner: left },
  );
  turned(
    minor,
    { x: 0, handle: 0.6 * b0, upper: low, lower: low + t2 },
    { outer: left - 4, inner: left - 4 - t2 },
  );
  const start = b1 + 6;
  turned(
    "kind-tu-border",
    {
      x: W,
      handle: Math.max(b1 + 30, start + t4),
      upper: low,
      lower: low + t4,
    },
    { outer: start, inner: start + t4 },
  );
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
