import { pickTimeLevel, type TimeLevel } from '@/lib/layout'

export type TimeRow = { level: Exclude<TimeLevel, 3>; tight: boolean }

/**
 * Room for the time controls in a row of the bench, in px: `beside` the rest of the row at its usual width, at
 * its `least`, and once the rest has given way (`alone`). `tight`: with a font larger than the default even
 * the shortest time controls stand on a narrow screen only where the rest gives way.
 */
export function pickTimeRow(widths: readonly number[], room: { beside: number; least: number; alone: number }): TimeRow {
  const tight = widths[2] > room.least + 0.5
  return { tight, level: pickTimeLevel(widths, tight ? room.alone : room.beside, false) as TimeRow['level'] }
}
