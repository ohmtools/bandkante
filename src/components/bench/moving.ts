import { makeEventListener } from "@solid-primitives/event-listener";
import { type Accessor, createEffect, onCleanup } from "solid-js";

import { canHaveFocus } from "~/lib/ohmtools/controls";
import { focusHome, focusQuietly, topmost } from "~/lib/ohmtools/last-used";
import type { Draft } from "~/state/draft";

import type { Mistake } from "./value-field";

let areMoving = false;

/** While parts of the bench change their place in the document, a field loses the focus, which it gets back. */
export const isMoving = () => areMoving || isPopupMoving;

/** A popup of the setup in which the focus is comes anew over the setup, once that has opened. */
let isPopupMoving = false;
let typed: { name: string; draft: Draft<Mistake> } | undefined;

/** The field that is open in such a popup goes with it, and the new one of its name goes on. */
export const handOver = (name: string, draft: Draft<Mistake>) => {
  typed = { name, draft };
};
export function takenOver(name: string) {
  if (typed?.name !== name) return undefined;
  const { draft } = typed;
  typed = undefined;
  return draft;
}
export const awaitField = (field: HTMLElement) => {
  awaited = field;
};

/** The field or the popup's button in use, until the setup that opens around it is there */
let awaited: HTMLElement | null = null;

/** The gate stands in the setup, but stays on the bench. */
const IN_USE =
  "[data-setup] :is([aria-expanded=true], input):not([data-source] *)";
const POPUP = "[data-popup]";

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
        isPopupMoving = !!awaited && !!focused?.closest(POPUP);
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
    if (isPopupMoving) return waitForPopup();
    awaited?.focus({ preventScroll: true });
    awaited = null;
  };
}

/** The setup takes the focus as it opens, and the popup comes some frames later. */
function waitForPopup(frames = 60) {
  requestAnimationFrame(() => {
    const popup = topmost();
    const isThere = !!popup && !popup.querySelector("[data-setup]");
    if (!isThere && frames && isPopupMoving) return waitForPopup(frames - 1);
    if (isThere && awaited && popup.contains(awaited))
      awaited.focus({ preventScroll: true });
    else if (isThere) focusHome(popup);
    awaited = null;
    typed = undefined;
    isPopupMoving = false;
  });
}

/** What goes without a counterpart leaves the focus to `home`, not to the page. */
export function followLostFocus(home: () => HTMLElement | null) {
  let focused: HTMLElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Later than all that gives the focus back itself.
  const lookLater = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (awaited || document.activeElement !== document.body) return;
      const isGone = focused && !canHaveFocus(focused);
      focused = undefined;
      const place = isGone && home();
      if (place) focusQuietly(place);
    });
  };
  makeEventListener(document, "focusin", ({ target }) => {
    focused = target as HTMLElement;
  });
  makeEventListener(
    document,
    "focusout",
    ({ relatedTarget }) => relatedTarget ?? lookLater(),
  );
  // Only Chromium says that the focused element is taken out of the document.
  const removals = new MutationObserver(() => {
    if (focused && !focused.isConnected) lookLater();
  });
  removals.observe(document, { childList: true, subtree: true });
  onCleanup(() => {
    clearTimeout(timer);
    removals.disconnect();
  });
}

/** WebKit takes what lies behind the sources for seen, and scrolls nothing. */
export const showFocused = (bench: () => HTMLElement) =>
  makeEventListener(document, "focusin", (event) => {
    const target = event.target as HTMLElement;
    if (bench().contains(target) && target.matches(":focus-visible"))
      target.scrollIntoView({ block: "nearest" });
  });
