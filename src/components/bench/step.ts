import { makeMediaQueryListener } from "@solid-primitives/media";
import { createSingletonRoot } from "@solid-primitives/rootless";
import { type Accessor, createSignal } from "solid-js";

import { currentStep, QUERIES, type Step } from "~/lib/ohmtools/steps";

/** A low window is a step of its own here, however wide it is. */
export type BenchStep = Step | "short";

const currentBenchStep = (): BenchStep =>
  matchMedia(QUERIES.short).matches ? "short" : currentStep();

/** One signal for all, so that nobody lags behind */
export const createBenchStep: () => Accessor<BenchStep> = createSingletonRoot(
  () => {
    const [step, setStep] = createSignal(currentBenchStep());
    for (const query of [QUERIES.short, QUERIES.wide, QUERIES.compact])
      makeMediaQueryListener(query, () => setStep(currentBenchStep()));
    return step;
  },
);
