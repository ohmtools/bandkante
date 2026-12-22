import { m } from '@/i18n'
import type { LensAxes } from '@/lib/draw/lens'
import { formatTrim } from '@/lib/format'

export function lensAxes(o: Partial<Omit<LensAxes, 'fmt'>>): LensAxes {
  return { x: m.axis.position, ...o, fmt: (v) => formatTrim(v, 2) }
}

// The frame holds E in V/cm, the title names kV/cm.
export const FIELD_ROWS = (): readonly string[] => [m.axis.charge, m.axis.fieldRow, m.axis.potential]
export const FIELD_SCALE: [number, number, number] = [1, 1e-3, 1]
