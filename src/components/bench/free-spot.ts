export type Box = { left: number; top: number; right: number; bottom: number }

/**
 * Left and top edge of the value of an arrow that runs along the bottom of `room` in `strip`: above the arrow at
 * its start, else on it, each time moved aside only as far as it must to lie on none of `taken` (handles, the
 * name of the effect), but never clear of the strip: the mouse goes from there to the value. `null`: no room,
 * the value is left out.
 */
export function freeSpot(label: { width: number; height: number }, strip: Box, room: Box, taken: readonly Box[]): { left: number; top: number } | null {
  const home = strip.left
  const lefts = [home, ...taken.flatMap((b) => [b.left - label.width, b.right])].sort((a, b) => Math.abs(a - home) - Math.abs(b - home))
  for (const top of [strip.top - label.height, room.bottom - label.height]) {
    for (const left of lefts) {
      const right = left + label.width
      const bottom = top + label.height
      const inside = left >= room.left && top >= room.top && right <= room.right && bottom <= room.bottom
      if (inside && left < strip.right && right > strip.left && taken.every((b) => b.left >= right || b.right <= left || b.top >= bottom || b.bottom <= top)) return { left, top }
    }
  }
  return null
}
