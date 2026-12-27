import { makeMediaQueryListener } from "@solid-primitives/media";
import { createSingletonRoot } from "@solid-primitives/rootless";
import { createMemo, createSignal } from "solid-js";

import { currentStep, QUERIES, type Step } from "~/lib/ohmtools/steps";
import { createIsPrinted } from "~/lib/ohmtools/printing";

/** A low window is a step of its own here, however wide it is. */
export type BenchStep = Step | "short";

const currentBenchStep = (): BenchStep => {
  if (matchMedia("print").matches) return "compact";
  return matchMedia(QUERIES.short).matches ? "short" : currentStep();
};

/** One signal for all, so that nobody lags behind. On paper the bench is always the compact one. */
export const createBenchStep = createSingletonRoot(() => {
  const isPrinted = createIsPrinted();
  const [step, setStep] = createSignal(currentBenchStep());
  for (const query of ["print", QUERIES.short, QUERIES.wide, QUERIES.compact])
    makeMediaQueryListener(query, () => setStep(currentBenchStep()));
  return createMemo<BenchStep>(() => (isPrinted() ? "compact" : step()));
});
