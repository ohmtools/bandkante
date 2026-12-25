import { type Accessor, createEffect } from "solid-js";

import { canHaveFocus } from "~/lib/ohmtools/controls";

let areMoving = false;

/** While parts of the bench change their place in the document, a field loses the focus, which it gets back. */
export const isMoving = () => areMoving;

/** Another step moves parts of the bench: what had the focus has it again, else `onLost` finds a place for it. */
export function keepFocus(
  step: Accessor<unknown>,
  options: {
    isInUse: () => boolean;
    onMoved: (wasInUse: boolean) => void;
    onLost: () => void;
  },
) {
  createEffect(
    () => {
      step();
      areMoving = true;
      return {
        focused: document.activeElement as HTMLElement | null,
        wasInUse: options.isInUse(),
      };
    },
    ({ focused, wasInUse }, before) => {
      areMoving = false;
      if (!before) return;
      options.onMoved(wasInUse);
      if (!focused || focused === document.body) return;
      if (document.activeElement === focused) return;
      if (focused.isConnected && canHaveFocus(focused))
        focused.focus({ preventScroll: true });
      else options.onLost();
    },
  );
}
