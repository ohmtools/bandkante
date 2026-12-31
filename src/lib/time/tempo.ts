import { clamp } from "~/lib/clamp";
import type { Simulation } from "~/lib/settings";

import { LASTS } from "./glide";

/** How fast time passes on the screen */
export interface Tempo {
  /** Slow motion: so many seconds on the screen for one of the device, 1 is real time. */
  slow: number;
  /** Of one step, s on the screen */
  step: number;
  /** Factor of particles and currents */
  particles: number;
  /** A change adjusts the slow motion. */
  auto: boolean;
}

export const SLOW_STEPS: readonly number[] = Array.from(
  { length: 40 },
  (_, i) => [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3),
);
export const STEP_SIZES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1] as const;
export const PARTICLE_FACTORS = [0.25, 0.5, 1, 2, 4] as const;

const SLOWEST = SLOW_STEPS[SLOW_STEPS.length - 1];

const withDefaults = (slow: number): Tempo => ({
  slow,
  step: 0.05,
  particles: 1,
  auto: true,
});

export const TEMPO: Readonly<Record<Simulation, Tempo>> = {
  crystal: withDefaults(5e4),
  junction: withDefaults(5e4),
  bipolar: withDefaults(2e9),
  mosfet: withDefaults(5e7),
};

const isWithin = (value: unknown, steps: readonly number[]) =>
  typeof value === "number" &&
  value >= steps[0] &&
  value <= steps[steps.length - 1];

export function isTempo(value: unknown): value is Tempo {
  if (typeof value !== "object" || value === null) return false;
  const { slow, step, particles, auto } = value as Record<string, unknown>;
  return (
    isWithin(slow, SLOW_STEPS) &&
    isWithin(step, STEP_SIZES) &&
    isWithin(particles, PARTICLE_FACTORS) &&
    typeof auto === "boolean"
  );
}

export function isDefault(tempo: Tempo, simulation: Simulation) {
  const { slow, step, particles, auto } = TEMPO[simulation];
  return (
    tempo.slow === slow &&
    tempo.step === step &&
    tempo.particles === particles &&
    tempo.auto === auto
  );
}

/** Set by hand it stays. */
export const withSlow = (tempo: Tempo, slow: number): Tempo => ({
  ...tempo,
  slow: clamp(slow, 1, SLOWEST),
  auto: false,
});

/** s on the screen that the main time takes, at least and at most: so nobody waits longer than six for a process. */
const SHORTEST = 0.1;
const LONGEST = 1;

/** For a change with the main time `tau`; one that replaces a running process is never shown slower. */
export function adjusted(tempo: Tempo, tau: number, isRunning: boolean): Tempo {
  if (!tempo.auto || !(tau > 0)) return tempo;
  let { slow } = tempo;
  while (!isRunning && tau * slow < SHORTEST && slow * 10 <= SLOWEST)
    slow *= 10;
  while (tau * slow > LONGEST && slow / 10 >= 1) slow /= 10;
  return slow === tempo.slow ? tempo : { ...tempo, slow };
}

/** Switched on again: a slow motion in which the process would take too long gives way to the `usual` one. */
export function automatic(tempo: Tempo, tau: number, usual: number): Tempo {
  const on = { ...tempo, auto: true };
  const fits = adjusted(on, tau, true) === on;
  return fits ? on : adjusted({ ...on, slow: usual }, tau, true);
}

/** So long at most stored charge flows off until the diode blocks, s on the screen: about a tenth of the process, and all that there is to see. */
const LONGEST_RECOVERY = 5;

/** How slow it runs until then; set by hand it is the same all the time. */
export function slowUntil(tempo: Tempo, recovery: number | undefined) {
  if (!tempo.auto || !recovery) return tempo.slow;
  const slower = SLOW_STEPS.findLast(
    (slow) => slow * recovery <= LONGEST_RECOVERY,
  );
  return Math.max(tempo.slow, slower ?? 0);
}

/** The time in the device `seconds` on the screen after t, or before it */
export function timeAfter(
  t: number,
  seconds: number,
  tempo: Tempo,
  recovery: number | undefined,
) {
  const slow = slowUntil(tempo, recovery);
  if (!recovery || slow === tempo.slow) return t + seconds / tempo.slow;
  const end = recovery * slow;
  const seen = t <= recovery ? t * slow : end + (t - recovery) * tempo.slow;
  const next = seen + seconds;
  return next <= end ? next / slow : recovery + (next - end) / tempo.slow;
}

/** What nature shows in an instant, or not in this time at all, takes no longer than this, s on the screen. */
const LONGEST_GLIDE = 2;

/** The main time of a change that only glides. In a tempo set by hand it is that of the device. */
export function glideTime(tempo: Tempo, tau: number, isRunning: boolean) {
  if (!tempo.auto) return tau;
  const { slow } = adjusted(tempo, tau, isRunning);
  return Math.min(tau, LONGEST_GLIDE / (LASTS * slow));
}

/** "Process: about …", s on the screen until 95 % of a change are done, those after the `recovery` if charge has to flow off first */
export const lasts = (tempo: Tempo, tau: number, recovery = 0) =>
  recovery * slowUntil(tempo, recovery) + 3 * tau * tempo.slow;
