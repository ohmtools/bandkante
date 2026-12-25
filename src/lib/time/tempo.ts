import type { Simulation } from "~/lib/settings";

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
  slow: Math.min(SLOWEST, Math.max(1, slow)),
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

/** "Process: about …", s on the screen until 95 % of a change are done */
export const lasts = ({ slow }: Tempo, tau: number) => 3 * tau * slow;

/** Where a ratio stands on the track, 0 to 1: the steps evenly, others between them by the logarithm */
export function placeOfSlow(slow: number): number {
  const after = SLOW_STEPS.findIndex((step) => step > slow);
  if (after === 0) return 0;
  if (after < 0) return 1;
  const [below, above] = [SLOW_STEPS[after - 1], SLOW_STEPS[after]];
  const part = Math.log(slow / below) / Math.log(above / below);
  return (after - 1 + part) / (SLOW_STEPS.length - 1);
}

/** The step nearest to a place on the track */
export const slowAt = (place: number): number =>
  SLOW_STEPS[
    Math.round(Math.min(1, Math.max(0, place)) * (SLOW_STEPS.length - 1))
  ];
