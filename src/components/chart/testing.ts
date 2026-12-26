import type { Line } from "~/lib/chart";

import type { Layout } from "./layout";

/** Height of a curve at 21 even places over the area, `null` where it has none in there */
export function heightsOf(layout: Layout, line: Line) {
  const { area } = layout;
  const { x, y } = layout.wayOf(line);
  const HAIR = 1e-6;
  return Array.from({ length: 21 }, (_, k) => {
    const at = area.left + (k / 20) * (area.right - area.left);
    const i = x.findIndex(
      (from, i) =>
        from <= at + HAIR &&
        x[i + 1] >= at - HAIR &&
        !Number.isNaN(y[i] + y[i + 1]),
    );
    if (i < 0) return null;
    const share = (at - x[i]) / (x[i + 1] - x[i] || 1);
    const height = y[i] + (y[i + 1] - y[i]) * share;
    const isInside = height > area.top - 0.5 && height < area.bottom + 0.5;
    return isInside ? height : null;
  });
}

/** A layout as the reference writes it */
export const inWords = ({
  area,
  zero,
  guides,
  below,
  legend,
  ...rest
}: Layout) => ({
  area: [area.left, area.top, area.right, area.bottom],
  x: rest.x.map(({ text, at }) => [text, at]),
  y: rest.y.map(({ text, at }) => [text, at]),
  zero,
  guides,
  below,
  legend: legend.map(({ name }) => name),
  point: rest.point && { ...rest.point, foot: rest.foot },
});
