// Achsentitel der Linsen: x ist der Ort, y je nach Linse; Zahlen mit dem Dezimalzeichen der Sprache
import { getLocale, m } from '@/i18n'
import type { LensAxes } from '@/lib/draw/lens'
import { formatTrim } from '@/lib/format'

export function lensAxes(o: Partial<Omit<LensAxes, 'fmt'>>): LensAxes {
  return { x: m.axis.position, ...o, fmt: (v) => formatTrim(v, getLocale(), 2) }
}

/** Feld und Ladung: drei Zeilen; E im Bild in V/cm, im Titel in kV/cm */
export const FIELD_ROWS = (): readonly string[] => [m.axis.charge, m.axis.fieldRow, m.axis.potential]
export const FIELD_SCALE: [number, number, number] = [1, 1e-3, 1]
