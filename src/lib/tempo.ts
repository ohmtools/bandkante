// Geschwindigkeit (Abschnitt 7): Zeitlupe als Verhältnis zur Echtzeit, Schrittweite als Zeit auf dem
// Bildschirm, ein Faktor für Teilchen und Ströme, automatische Anpassung. Gilt je Simulation, wird
// lokal gemerkt, steht nicht im Link und nicht in den Einstellungen.
import type { Sim } from '@/lib/sims'

/** Stufen 1, 2, 5 von 1 bis 10¹³ */
export const SLOW_STEPS: readonly number[] = (() => {
  const out: number[] = []
  for (let k = 0; k <= 13; k++) for (const m of [1, 2, 5]) if (m * 10 ** k <= 1e13) out.push(m * 10 ** k)
  return out
})()

/** Schrittweiten auf dem Bildschirm in s: 0,01 bis 1 in den Stufen 1, 2, 5 */
export const STEP_SIZES: readonly number[] = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]

/** Faktoren für Teilchen und Ströme */
export const PARTICLE_FACTORS: readonly number[] = [0.25, 0.5, 1, 2, 4]

export type Tempo = {
  /** Zeitlupe: Bildschirmzeit je echter Zeit (50 000 heißt 1 : 50 000) */
  slow: number
  /** Schrittweite als Zeit auf dem Bildschirm, s */
  step: number
  particles: number
  auto: boolean
}

export const DEFAULT_TEMPO: Record<Sim, Tempo> = {
  crystal: { slow: 5e4, step: 0.05, particles: 1, auto: true },
  junction: { slow: 5e4, step: 0.05, particles: 1, auto: true },
  bipolar: { slow: 2e9, step: 0.05, particles: 1, auto: true },
  mosfet: { slow: 5e7, step: 0.05, particles: 1, auto: true },
}

export const SCREEN_MIN = 0.15
export const SCREEN_MAX = 2

/** Bildschirmzeit, bis ein Vorgang auf 5 % am Ziel ist: 3 × Hauptzeit × Faktor (er endet nach 5 ×) */
export function processScreenTime(tauMain: number, slow: number): number {
  return 3 * tauMain * slow
}

/**
 * Automatisch anpassen: die Zeitlupe bleibt, solange die Hauptzeit auf dem Bildschirm zwischen
 * 0,15 und 2 s liegt; sonst springt sie in Zehnerschritten, bis sie wieder passt. Echtzeit (1) ist
 * die Grenze nach unten, 10¹³ nach oben.
 */
export function autoSlow(slow: number, tauMain: number): number {
  if (!(tauMain > 0) || !Number.isFinite(tauMain)) return slow
  let s = slow
  for (let i = 0; i < 30; i++) {
    const screen = tauMain * s
    if (screen < SCREEN_MIN && s * 10 <= 1e13) s *= 10
    else if (screen > SCREEN_MAX && s / 10 >= 1) s /= 10
    else break
  }
  return s
}

/** Nächste Stufe zu einem Wert */
export function nearestStep(steps: readonly number[], v: number): number {
  let best = steps[0]
  for (const s of steps) if (Math.abs(Math.log(s / v)) < Math.abs(Math.log(best / v))) best = s
  return best
}

export function isDefaultTempo(sim: Sim, t: Tempo): boolean {
  const d = DEFAULT_TEMPO[sim]
  return t.slow === d.slow && t.step === d.step && t.particles === d.particles && t.auto === d.auto
}

/**
 * Von `pos` um n Stufen weiter auf einer Bahn, deren Stufen `step` auseinander liegen: von einem Wert
 * dazwischen (eingetippt) zählt die erste Stufe schon als Schritt, sonst spränge die Taste über sie.
 * Der kleine Spielraum fängt die Rundung von i/n ab.
 */
export function stepFrom(pos: number, step: number, n: number): number {
  const i = pos / step
  return ((n > 0 ? Math.floor(i + 1e-6) : Math.ceil(i - 1e-6)) + n) * step
}
