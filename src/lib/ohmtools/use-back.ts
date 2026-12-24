// ohmtools/design: shadcn/src/lib/ohmtools/use-back.ts (copied by `ohmtools-design add`, do not edit)
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { comeAnewAbove, overPopup, popupOpen, showInTurn, whileOpen } from "@/lib/ohmtools/in-turn";
import { withoutMotion } from "@/lib/ohmtools/motion";
import { focusTrail, focusTrailSince, pressedUnfocused } from "@/lib/ohmtools/page-focus";
import { nextOpening, openLevel, type Layer } from "@/lib/ohmtools/page-history";
import { currentStep, useStep, type Step } from "@/lib/ohmtools/steps";

export type Opening = {
  order: number;
  focusBefore: readonly HTMLElement[];
  // The phone was: another element shows it now, opened without the focus on what opened it.
  turned: boolean;
  // Asked as an element goes: open still, another one takes its place.
  turning?: () => boolean;
  // Base UI does not know where the focus belongs: what opened it was pressed in Safari, the app's own
  // `Suspense` has hidden it or what lies under it, or it shows another panel now.
  hidden?: boolean;
};

type OpeningState = Omit<Opening, "turning"> & { open: boolean; step: Step; shows?: string };

// `turning` holds these two alone: the whole state would keep every one before it.
const openingFrom = (state: OpeningState) => {
  const { open, step } = state;
  return { ...state, turning: () => open && step !== currentStep() };
};

// `shows` tells the panels apart that one container shows in turn: each has its own opener.
export function useOpening(open: boolean, shows?: string): Opening {
  const step = useStep();
  const [last, setLast] = useState(() =>
    openingFrom({ open: false, step, shows, order: 0, focusBefore: [], turned: false }),
  );
  let next = last;
  if (last.open !== open) {
    next = openingFrom(
      open
        ? {
            open,
            step,
            shows,
            order: nextOpening(),
            focusBefore: focusTrail(),
            turned: false,
            hidden: pressedUnfocused(),
          }
        : { ...last, open },
    );
  } else if (last.step !== step) next = openingFrom({ ...last, step, turned: open || last.turned });
  else if (last.shows !== shows)
    next = openingFrom({
      ...last,
      shows,
      ...(open && { hidden: true, focusBefore: focusTrailSince(last.focusBefore) }),
    });
  if (next !== last) setLast(next);
  const { order } = next;
  const markHidden = useEffectEvent(() => setLast(openingFrom({ ...next, hidden: true })));
  useEffect(() => (open ? whileOpen(order, () => markHidden()) : undefined), [open, order]);
  useShownAgain(() => {
    if (!open) return;
    markHidden();
    comeAnewAbove(order);
  });
  return next;
}

// Runs as `Suspense` or `Activity` shows the component again: layout effects start anew then.
function useShownAgain(run: () => void) {
  const before = useRef(false);
  const again = useEffectEvent(run);
  useLayoutEffect(() => {
    if (before.current) again();
    before.current = true;
  }, []);
}

// `false` for a moment when an open popup is built anew: for another `place`, or because the turn
// has built one under it anew, which would cover it.
export function useInTurn(open: boolean, { order }: Opening, place: unknown): boolean {
  const step = useStep();
  const [shown, setShown] = useState<{ step: Step; place: unknown } | null>({ step, place });
  if (!open && (shown?.step !== step || shown.place !== place)) setShown({ step, place });
  const waits = open && (shown === null || shown.place !== place);
  const turned = open && shown?.step !== step;
  useLayoutEffect(() => {
    if (!waits && !turned) return;
    const show = (now: typeof shown) => flushSync(() => setShown(now));
    return showInTurn(order, (overAnother) => {
      show(!waits && overAnother ? null : { step, place });
      return waits;
    });
  }, [waits, turned, order, step, place]);
  const comeAnew = useEffectEvent(() => setShown(null));
  useEffect(() => (open ? whileOpen(order, () => comeAnew()) : undefined), [open, order]);
  return !waits;
}

export function usePopupOpen(open: boolean, { order }: Opening) {
  useLayoutEffect(() => (open ? popupOpen(order) : undefined), [open, order]);
}

// Known once what closes in the same moment has closed. Stays the same while it is open, whatever
// closes under it: another element would show it.
export function useOverPopup(open: boolean, { order }: Opening): { known: boolean; over: boolean } {
  const [at, setAt] = useState({ order: 0, over: false });
  useLayoutEffect(() => {
    if (open && at.order !== order) setAt({ order, over: overPopup(order) });
  }, [open, order, at.order]);
  return { known: at.order === order, over: at.over };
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
