// ohmtools/design: shadcn/src/lib/ohmtools/use-back.ts (copied by `ohmtools-design add`, do not edit)
import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { showInTurn } from "@/lib/ohmtools/in-turn";
import { withoutMotion } from "@/lib/ohmtools/motion";
import { focusTrail } from "@/lib/ohmtools/page-focus";
import { nextOpening, openLevel, type Layer } from "@/lib/ohmtools/page-history";
import { useStep, type Step } from "@/lib/ohmtools/steps";

export type Opening = {
  order: number;
  focusBefore: readonly HTMLElement[];
  // The phone was: another element shows it now, opened without the focus on what opened it.
  turned: boolean;
};

export function useOpening(open: boolean): Opening {
  const step = useStep();
  const [last, setLast] = useState<Opening & { open: boolean; step: Step }>({
    open: false,
    step,
    order: 0,
    focusBefore: [],
    turned: false,
  });
  let next = last;
  if (last.open !== open) {
    next = open
      ? { open, step, order: nextOpening(), focusBefore: focusTrail(), turned: false }
      : { ...last, open };
  } else if (last.step !== step) next = { ...last, step, turned: open || last.turned };
  if (next !== last) setLast(next);
  return next;
}

// `false` for a moment when an open popup is built anew for another `place`.
export function useInTurn(open: boolean, { order }: Opening, place: unknown): boolean {
  const [shown, setShown] = useState(place);
  if (!open && shown !== place) setShown(place);
  const waits = open && shown !== place;
  useLayoutEffect(() => {
    if (waits) return showInTurn(order, () => flushSync(() => setShown(place)));
  }, [waits, order, place]);
  return !waits;
}

export function useBack(
  open: boolean,
  layer: Layer,
  back: (() => void) | undefined,
  opening?: Opening,
) {
  const own = useOpening(open);
  const { order } = opening ?? own;
  const onBack = useEffectEvent((seen: boolean) => {
    if (!back) return false;
    if (seen) withoutMotion(back);
    else back();
    return true;
  });
  useEffect(
    () => (open ? openLevel(layer, (seen) => onBack(seen), order) : undefined),
    [open, layer, order],
  );
}
