import { describe, expect, it } from 'vitest'

import { freeSpot, type Box } from '@/components/bench/free-spot'

// The transistor on phones as measured there, in px: the 44px handles at the emitter, the base and the
// collector, the name of the effect above the base.
const scene = (width: number, height: number, base: [number, number]) => {
  const handle = (x: number): Box => ({ left: x - 22, top: height / 2 - 22, right: x + 22, bottom: height / 2 + 22 })
  const middle = (base[0] + base[1]) / 2
  return {
    room: { left: 0, top: 0, right: width, bottom: height },
    strip: { left: base[0], top: height - 20, right: base[1], bottom: height },
    taken: [handle(30), handle(base[1]), handle(width - 30), { left: middle - 53, top: 8, right: middle + 53, bottom: 32 }],
  }
}
const label = { width: 82, height: 22 }
const spot = (s: ReturnType<typeof scene>) => freeSpot(label, s.strip, s.room, s.taken)

describe('Value of the diffusion length in the device', () => {
  it('stands above its arrow at the start of the base', () => {
    expect(spot(scene(328, 160, [90, 156]))).toEqual({ left: 90, top: 118 })
  })

  it('moves aside in a low device instead of lying on the handle of the base, which must stay easy to grab', () => {
    const s = scene(392, 87, [107, 187])
    expect(spot(s)).toEqual({ left: 187 - 22 - label.width, top: 45 })
  })

  it('lies on its arrow where above it the name of the effect is in the way, not beyond the handle: there the mouse would lose it', () => {
    const s = scene(304, 68, [80, 158])
    const narrow = { ...label, width: 60 }
    expect(freeSpot(narrow, s.strip, s.room, s.taken)).toEqual({ left: 158 - 22 - narrow.width, top: 46 })
  })

  it('is left out where it would lie on a handle or on the name of the effect everywhere', () => {
    expect(spot(scene(254, 45, [69, 121]))).toBeNull()
  })
})
