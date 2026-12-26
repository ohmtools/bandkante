import type { Scale } from "~/lib/scales";

/** A track that takes only these steps, all as far apart. What was typed stands between two of them by its logarithm. */
export function scaleOfSteps(
  steps: readonly number[],
  { isReversed = false } = {},
): Scale {
  const last = steps.length - 1;
  const turned = (share: number) => (isReversed ? 1 - share : share);
  return {
    min: steps[0],
    max: steps[last],
    step: 1 / last,
    none: 0,
    valueAt: (share) => steps[Math.round(turned(share) * last)],
    shareOf: (value) => {
      const above = steps.findIndex((step) => step >= value);
      if (above <= 0) return turned(above < 0 ? 1 : 0);
      const [low, high] = [steps[above - 1], steps[above]];
      const part = Math.log(value / low) / Math.log(high / low);
      return turned((above - 1 + part) / last);
    },
  };
}
