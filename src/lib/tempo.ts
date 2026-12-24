import type { Sim } from '@/lib/sims'

export const SLOW_STEPS: readonly number[] = (() => {
  const out: number[] = []
  for (let k = 0; k <= 13; k++) for (const m of [1, 2, 5]) if (m * 10 ** k <= 1e13) out.push(m * 10 ** k)
  return out
})()

/** s on screen */
export const STEP_SIZES: readonly number[] = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]

export const PARTICLE_FACTORS: readonly number[] = [0.25, 0.5, 1, 2, 4]

export type Tempo = {
  /** screen time per real time: 50 000 means 1 : 50 000 */
  slow: number
  /** s on screen */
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

/** Until a process is within 5 % of its end: three times the main time */
export function processScreenTime(tauMain: number, slow: number): number {
  return 3 * tauMain * slow
}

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

/** A change during a process replaces it, but the ratio stays unless the new one would take too long: while dragging it would jump back and forth. */
export function nextSlow(slow: number, tauMain: number, running: boolean): number {
  const next = autoSlow(slow, tauMain)
  return running ? Math.min(slow, next) : next
}

export function nearestStep(steps: readonly number[], v: number): number {
  let best = steps[0]
  for (const s of steps) if (Math.abs(Math.log(s / v)) < Math.abs(Math.log(best / v))) best = s
  return best
}

/** Where a value stands on a track of evenly spaced steps, 0 to 1; one that is no step lies between two, by its logarithm */
export function logPosBetweenSteps(steps: readonly number[], v: number): number {
  const n = steps.length - 1
  for (let i = 0; i < n; i++) {
    const a = steps[i]
    const b = steps[i + 1]
    if ((v - a) * (v - b) <= 0) return (i + Math.log(v / a) / Math.log(b / a)) / n
  }
  return steps.indexOf(nearestStep(steps, v)) / n
}

export function isDefaultTempo(sim: Sim, t: Tempo): boolean {
  const d = DEFAULT_TEMPO[sim]
  return t.slow === d.slow && t.step === d.step && t.particles === d.particles && t.auto === d.auto
}

/** n steps of size `step` on from `pos`; from a value in between (typed in) the next one counts as the first step. 1e-6 absorbs the rounding of i/n */
export function stepFrom(pos: number, step: number, n: number): number {
  const i = pos / step
  return ((n > 0 ? Math.floor(i + 1e-6) : Math.ceil(i - 1e-6)) + n) * step
}

const KEY_STEPS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }

/** Like `stepFrom`, with `home` as one more step where it lies between two others */
function stepPastHome(pos: number, step: number, n: number, home: number): number {
  const to = stepFrom(pos, step, n)
  const onGrid = Math.abs(home / step - Math.round(home / step)) < 1e-6
  const dir = Math.sign(n)
  const passed = (home - pos) * dir > 1e-6 * step && (to - home) * dir > 0
  if (onGrid || !passed) return to
  const before = to - dir * step
  return (before - home) * dir > 0 ? before : home
}

/**
 * Where a key takes a slider, 0 to 1; `null`: not a key of the slider. `noneBelow`: the smallest position besides 0.
 * `home`: the last position not set by a key, a step of its own, so that keys there and back return to it
 */
export function keyPos(key: string, pos: number, step: number, noneBelow = 0, home = pos): number | null {
  if (key === 'Home') return 0
  if (key === 'End') return 1
  if (!Object.hasOwn(KEY_STEPS, key)) return null
  let next = stepPastHome(pos, step, KEY_STEPS[key], home)
  if (next > pos && pos < noneBelow) next = Math.max(next, noneBelow)
  else if (next < pos && next < noneBelow) next = 0
  return Math.min(1, Math.max(0, next))
}
