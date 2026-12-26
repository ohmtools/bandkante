import type { Way } from "~/components/canvas/lines";
import type { TextKey } from "~/lib/texts";

import type { Sheet, Span } from "./sheet";

/** Three pictures below each other */
export const threeRows = ({ area }: Sheet) => {
  const height = (area.bottom - area.top) / 3;
  return [0, 1, 2].map((i): Span => {
    const top = area.top + i * height;
    return { top, bottom: top + height };
  }) as [Span, Span, Span];
};

/** At the top of its row, at the bottom where one of the lines runs through it only at the top */
export const titleRow = (
  { title }: Sheet,
  text: TextKey,
  { top, bottom }: Span,
  lines: readonly Way[] = [],
) => title(text, { x: 6, y: top + 12, else: { y: bottom - 5, lines } });

export const wayOver = (
  x: Float64Array,
  values: ArrayLike<number>,
  y: (value: number) => number,
): Way => ({ x, y: Float64Array.from(values, y) });

/** On a plate at the right, as a curve may lie below it */
export const numberAt = ({ name, paper }: Sheet, text: string, y: number) =>
  name(text, {
    style: "number",
    align: "right",
    plate: true,
    at: [{ x: paper.width - 4, y }],
  });
