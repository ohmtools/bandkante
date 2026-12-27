// ohmtools/design: solid/src/lib/ohmtools/toast-room.ts (copied by `ohmtools-design add`, do not edit)
const MOST = 3;

/**
 * How many toasts have room over each other, the newest first: one always, and one whose height nobody knows yet is
 * tried. All in px
 */
export function toastsWithRoom(
  heights: readonly (number | undefined)[],
  room = Infinity,
  gap = 0,
) {
  let [count, taken] = [1, heights[0] ?? 0];
  while (count < MOST) {
    taken += gap + (heights[count] ?? 0);
    if (taken > room) break;
    count++;
  }
  return count;
}
