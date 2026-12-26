import {
  captureArtifact as capture,
  type CaptureOptions,
} from "@solidjs/diagnostics";

/** Counts runs, not milliseconds: a busy machine is no mistake in the code. */
const attribution = {
  hotTime: false,
  wastedRecompute: { minRuns: 5, ratio: 0.8, budgetMs: 0, windowMs: 1000 },
} as const;

export const captureArtifact = <T>(
  scenario: () => T | Promise<T>,
  options?: CaptureOptions,
) => capture(scenario, { attribution, ...options });
