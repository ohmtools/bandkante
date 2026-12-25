import { type Accessor, createEffect, onCleanup } from "solid-js";

const BEFORE_REPEATING = 420;
const BETWEEN = 90;

/** A button that acts when it is pressed, and again and again while it is held; `place`: where it stands */
export function whileHeld(act: () => void, place: Accessor<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => clearTimeout(timer);
  const again = (after: number) => {
    timer = setTimeout(() => {
      again(BETWEEN);
      act();
    }, after);
  };
  onCleanup(stop);
  createEffect(place, stop);
  return {
    onPointerDown(event: PointerEvent) {
      stop();
      if (event.button !== 0) return;
      again(BEFORE_REPEATING);
      act();
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    /** From the keyboard or a screen reader: no pointer has pressed it. */
    onClick(event: MouseEvent) {
      if (event.detail === 0) act();
    },
  };
}
