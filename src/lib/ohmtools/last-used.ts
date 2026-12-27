// ohmtools/design: solid/src/lib/ohmtools/last-used.ts (copied by `ohmtools-design add`, do not edit)
import { makeEventListener } from "@solid-primitives/event-listener";
import { onCleanup } from "solid-js";
import { canHaveFocus, controlAt, opensKeyboard } from "./controls";

const REMEMBERED = 8;

/**
 * What lies over the rest of the app, but not a popup that closes. What is under it is `inert`, but under a
 * popover at its button.
 */
const COVERS =
  "[data-popup]:not([data-closed]), [data-cover]:not([data-cover='column'])";
/** What keeps the focus as the control goes that has it */
const PLACES = "[data-popup], [data-cover], [data-cover-scroller]";
const TOASTS = "[data-slot=toast-region]";
const SCROLLERS = "[data-popup-scroller][tabindex], [data-cover-scroller]";

let used: readonly HTMLElement[] = [];
let touched = false;
let keyed = false;
/** What clicks now comes from a pointer, also what a label or a component clicks because of it. */
let byPointer = false;
/** `isLeft`: Tab or a press is about to move the focus away. */
let last:
  | {
      one: Element;
      place: HTMLElement | null;
      isInToast: boolean;
      isLeft?: boolean;
    }
  | undefined;

/** Remembers what is used and keeps the focus from getting lost, for as long as its owner is there: `AppShell` */
export function followFocus() {
  const use = ({ target }: Event) => {
    const control = controlAt(target);
    if (control)
      used = [control, ...used.filter((one) => one !== control)].slice(
        0,
        REMEMBERED,
      );
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Later than what gives the focus back itself.
  const lookLater = () => {
    clearTimeout(timer);
    timer = setTimeout(findLostFocus);
  };

  makeEventListener(
    document,
    "focusin",
    (event) => {
      use(event);
      const one = event.target as Element;
      last = {
        one,
        place: one.closest<HTMLElement>(PLACES),
        // Asked now: without motion a toast is gone at once.
        isInToast: one.closest(TOASTS) !== null,
      };
    },
    true,
  );
  makeEventListener(
    document,
    "focusout",
    (event) => event.relatedTarget ?? lookLater(),
    true,
  );
  const leave = (isLeft: boolean) => {
    if (last && !focusIsLost()) last.isLeft = isLeft;
  };
  makeEventListener(document, "mousedown", () => leave(true), true);
  // WebKit does not say that the focused element is taken out of the document.
  const removals = new MutationObserver(
    () => last && !last.one.isConnected && lookLater(),
  );
  removals.observe(document, { childList: true, subtree: true });
  const letGo = () => {
    byPointer = true;
    setTimeout(() => (byPointer = false));
  };
  for (const end of ["pointerup", "pointercancel"] as const)
    makeEventListener(document, end, letGo, true);
  // Safari does not focus a button that is pressed.
  makeEventListener(
    document,
    "click",
    (event) => {
      if (event.detail) letGo();
      // A screen reader's press is a click and nothing else.
      else if (!byPointer) keyed = true;
      use(event);
      leave(false);
    },
    true,
  );
  makeEventListener(
    document,
    "pointerdown",
    (event) => {
      touched = event.pointerType !== "mouse";
      keyed = false;
      byPointer = true;
      // Menus open on it. A finger may only begin to scroll, and they wait for its click.
      if (event.pointerType !== "touch") use(event);
    },
    true,
  );
  makeEventListener(
    document,
    "keydown",
    (event) => {
      touched &&= event.key !== "Tab";
      keyed = true;
      leave(event.key === "Tab");
    },
    true,
  );
  onCleanup(() => {
    clearTimeout(timer);
    removals.disconnect();
    used = [];
    last = undefined;
  });
}

function findLostFocus() {
  if (!last || !focusIsLost()) return;
  const { one, place, isInToast, isLeft } = last;
  last = undefined;
  const top = topmost();
  // A control is left on purpose, too, that goes with it, as notes give way to what they say. But nothing leaves
  // what covers the rest.
  if (isInToast && !isLeft)
    // F6 leads back from there, but not to what has gone since, as a popover does.
    used = used.filter((other) => !other.closest(TOASTS));
  else if (
    isLeft || canHaveFocus(one) ? !top?.contains(place ?? one) : !place && !top
  )
    return;
  focusHome(place && canHaveFocus(place) ? place : top);
}

/** What lies on top of the app and can be used: a popup over all else, also an editor's in the page */
export const topmost = () => {
  const usable = [...document.querySelectorAll<HTMLElement>(COVERS)].filter(
    canHaveFocus,
  );
  return usable.findLast((one) => "popup" in one.dataset) ?? usable.at(-1);
};

/** Gives the focus in `place` to `wanted`, else to what was used last, else to what scrolls in it */
export function focusHome(
  place: HTMLElement | undefined,
  wanted?: HTMLElement,
) {
  const home =
    lastUsedIn(place, wanted) ??
    place?.querySelector<HTMLElement>(SCROLLERS) ??
    place;
  if (home) focusQuietly(home);
  return home;
}

export const lastUsedIn = (
  place: HTMLElement | undefined,
  wanted?: HTMLElement,
) =>
  [wanted, ...used].find(
    (one) =>
      one &&
      (one === wanted ? takesFocusBack(one) : takesFocus(one)) &&
      (place?.contains(one) ?? true),
  );

/**
 * What is worked with now. UI SDK's `sourceOf` knows nothing of a press before its code is there, and the first
 * one opens what comes with it.
 */
export const lastInput = () =>
  keyed ? "keyboard" : touched ? "touch" : "mouse";

/** The controls focused or pressed last, newest first */
export const lastUsed = () => used;

/** Can it be focused now, and without opening a phone's keyboard? */
export const takesFocus = (one: HTMLElement) =>
  canHaveFocus(one) && !opensKeyboard(one);

/** The same for what was left for something else, where a field is fine without a touch */
export const takesFocusBack = (one: HTMLElement) =>
  touched ? takesFocus(one) : canHaveFocus(one);

/** Focuses without scrolling and, after a touch, without a ring: after typing browsers would show one. */
export function focusQuietly(element: HTMLElement) {
  element.focus(
    touched
      ? { preventScroll: true, focusVisible: false }
      : { preventScroll: true },
  );
}

/** Has nothing the focus that could keep it? What becomes `inert` or is hidden still has it for a moment. */
export function focusIsLost() {
  const now = document.activeElement;
  return !now || now === document.body || !canHaveFocus(now);
}

/** The buttons shown as pressed: in a header those of the open panels */
export const pressedButtons = () => [
  ...document.querySelectorAll<HTMLElement>("[aria-pressed='true']"),
];
