import { type Accessor, createEffect } from "solid-js";

import { canHaveFocus } from "~/lib/ohmtools/controls";

let areMoving = false;

/** While parts of the bench change their place in the document, a field loses the focus, which it gets back. */
export const isMoving = () => areMoving;

const IN_USE = "[data-setup] :is([aria-expanded=true], input)";

/** Another step moves parts of the bench: what had the focus has it again, else `onLost` finds a place for it. */
export function keepFocus(
  step: Accessor<unknown>,
  setup: {
    isBehindButton: Accessor<boolean>;
    /** It goes behind its button, or comes back. */
    onMoved: (isInUse: boolean) => void;
    onLost: () => void;
  },
) {
  createEffect(
    () => {
      step();
      areMoving = true;
      return {
        focused: document.activeElement as HTMLElement | null,
        isInUse: document.querySelector(IN_USE) !== null,
        isBehindButton: setup.isBehindButton(),
      };
    },
    ({ focused, isInUse, isBehindButton }, before) => {
      areMoving = false;
      if (!before) return;
      if (isBehindButton !== before.isBehindButton)
        setup.onMoved(isBehindButton && isInUse);
      if (!focused || focused === document.body) return;
      if (document.activeElement === focused) return;
      if (focused.isConnected && canHaveFocus(focused))
        focused.focus({ preventScroll: true });
      else setup.onLost();
    },
  );
}
