import { makeEventListener } from "@solid-primitives/event-listener";
import { type Accessor, createEffect } from "solid-js";

import { canHaveFocus } from "~/lib/ohmtools/controls";

let areMoving = false;

/** While parts of the bench change their place in the document, a field loses the focus, which it gets back. */
export const isMoving = () => areMoving;

/** The field or the popup's button in use, until the setup that opens around it is there */
let awaited: HTMLElement | null = null;

/** The gate stands in the setup, but stays on the bench. */
const IN_USE =
  "[data-setup] :is([aria-expanded=true], input):not([data-source] *)";

/**
 * Another step moves parts of the bench: what had the focus has it again, else `onLost` finds a place for it. The
 * returned function is for the setup as it is there behind its button.
 */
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
        inUse: document.querySelector<HTMLElement>(IN_USE),
        isBehindButton: setup.isBehindButton(),
      };
    },
    ({ focused, inUse, isBehindButton }, before) => {
      areMoving = false;
      awaited = null;
      if (!before) return;
      if (isBehindButton !== before.isBehindButton) {
        if (isBehindButton) awaited = inUse;
        setup.onMoved(awaited !== null);
        if (awaited) return;
      }
      if (!focused || focused === document.body) return;
      if (document.activeElement === focused) return;
      if (focused.isConnected && canHaveFocus(focused))
        focused.focus({ preventScroll: true });
      else setup.onLost();
    },
  );
  return () => {
    awaited?.focus({ preventScroll: true });
    awaited = null;
  };
}

/** WebKit takes what lies behind the sources for seen, and scrolls nothing. */
export const showFocused = (bench: () => HTMLElement) =>
  makeEventListener(document, "focusin", (event) => {
    const target = event.target as HTMLElement;
    if (bench().contains(target) && target.matches(":focus-visible"))
      target.scrollIntoView({ block: "nearest" });
  });
