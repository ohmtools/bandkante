import { clamp } from "~/lib/clamp";

import type { Way } from "./lines";

/** What a text takes of a picture, in px */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Whether a line passes through a box */
function passes({ x, y }: Way, { left, right, top, bottom }: Box) {
  for (let i = 1; i < x.length; i++) {
    if (x[i] < left || x[i - 1] > right) continue;
    const at = (place: number) => {
      const share = (place - x[i - 1]) / (x[i] - x[i - 1] || 1);
      return y[i - 1] + clamp(share) * (y[i] - y[i - 1]);
    };
    const [a, b] = [at(left), at(right)];
    if (Math.min(a, b) < bottom && Math.max(a, b) > top) return true;
  }
  return false;
}

interface Wish {
  box: Box;
  /** Where no line should run through; the box if not said */
  clear?: Box;
}

/** The texts of a picture: they give way to what is there before them, and to lines where they can. */
export function createRoom() {
  const taken: Box[] = [];
  const isFree = (box: Box) =>
    taken.every(
      (one) =>
        box.right <= one.left ||
        box.left >= one.right ||
        box.bottom <= one.top ||
        box.top >= one.bottom,
    );
  return {
    take: (box: Box) => void taken.push(box),
    /** Takes the first wished place that is free, best without a line in it; `undefined` without room */
    first<W extends Wish>(
      wishes: readonly W[],
      lines: readonly Way[] = [],
    ): W | undefined {
      const free = wishes.filter(({ box }) => isFree(box));
      const best =
        free.find(
          ({ box, clear = box }) => !lines.some((line) => passes(line, clear)),
        ) ?? free[0];
      if (best) taken.push(best.box);
      return best;
    },
  };
}
