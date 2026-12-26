import type { Way } from "~/components/canvas/lines";
import type { TextKey } from "~/lib/texts";

import type { Sheet, Span } from "./sheet";

/** Three pictures below each other, each with its title */
export function threeRows(
  { area, title }: Sheet,
  titles: readonly [TextKey, TextKey, TextKey],
) {
  const height = (area.bottom - area.top) / 3;
  return titles.map((text, i): Span => {
    const top = area.top + i * height;
    title(text, { x: 6, y: top + 12 });
    return { top, bottom: top + height };
  });
}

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
