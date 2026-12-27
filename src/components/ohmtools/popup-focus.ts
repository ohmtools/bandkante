// ohmtools/design: solid/src/components/ohmtools/popup-focus.ts (copied by `ohmtools-design add`, do not edit)
import { useWindowSize } from "@solid-primitives/resize-observer";
import { createEventListener } from "@solid-primitives/event-listener";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from "solid-js";
import { controlsIn, opensKeyboard } from "~/lib/ohmtools/controls";
import { lastInput } from "~/lib/ohmtools/last-used";
import { currentStep } from "~/lib/ohmtools/steps";

/** The one part of a popup that scrolls */
const SCROLLER = "[data-popup-scroller]";
const scrollerOf = (one: Element) => one.closest<HTMLElement>(SCROLLER);

export type FirstFocus = {
  /** What the app wants, on every step */
  named?: (() => HTMLElement | undefined) | undefined;
  /** Default: the first control */
  preferred?: () => HTMLElement | undefined;
  /** A drawer or a page: its keys scroll it. */
  narrow: boolean;
};

/** What has the focus first in a popup: something in sight, so that it opens at its beginning */
export function firstFocus(
  popup: HTMLElement,
  { named, preferred, narrow }: FirstFocus,
) {
  const wanted = named?.();
  if (wanted) return wanted;
  const scroller = popup.querySelector<HTMLElement>(SCROLLER)!;
  const now = document.activeElement;
  if (now instanceof HTMLElement && now !== scroller && scroller.contains(now))
    return now;
  if (narrow) return scroller;
  const control = preferred?.() ?? controlsIn(scroller)[0];
  if (!control || !fitsIn(scroller, control)) return scroller;
  // It would open the keyboard, which covers the popup.
  return lastInput() === "touch" && opensKeyboard(control) ? scroller : control;
}

const fitsIn = (scroller: Element, one: Element) =>
  one.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().bottom;

/** How high the on-screen keyboard leaves the window, however large two fingers have made the page */
const heightLeft = () => {
  const { height, scale } = window.visualViewport ?? { height: 0, scale: 1 };
  return Math.round(height * scale);
};

const PICKED = "[aria-checked=true], [aria-selected=true]";

/** The picked entry of a list, scrolled to the middle */
export function scrollToPicked(list: HTMLElement) {
  const picked = list.querySelector<HTMLElement>(PICKED);
  if (picked) scrollToMiddle(picked);
  return picked ?? undefined;
}

export function scrollToMiddle(one: HTMLElement) {
  const scroller = scrollerOf(one);
  if (!scroller) return;
  const [entry, all] = [
    one.getBoundingClientRect(),
    scroller.getBoundingClientRect(),
  ];
  scroller.scrollTop += entry.top - all.top - (all.height - entry.height) / 2;
}

type Watched = {
  surface: () => HTMLElement | undefined;
  isOpen: Accessor<boolean>;
  narrow: Accessor<boolean>;
  /** What it hangs on, but on phones */
  anchor?: Accessor<Element | undefined> | undefined;
};

/**
 * What has the focus in a popup stays in sight as the window changes or the on-screen keyboard comes, unless somebody has scrolled away from it, and as
 * Tab turns round at the ends. The returned function begins to watch the popup's element.
 */
export function keepFocusInSight({ surface, isOpen, narrow, anchor }: Watched) {
  let isLeft = false;
  const show = () => {
    const focused = document.activeElement;
    if (surface() !== focused && surface()?.contains(focused))
      focused?.scrollIntoView({ block: "nearest" });
  };
  const windowSize = useWindowSize();
  const [left, setLeft] = createSignal(heightLeft());
  createEventListener(
    () => (isOpen() ? window.visualViewport : undefined) ?? undefined,
    "resize",
    () => setLeft(heightLeft()),
  );
  const size = createMemo(
    () => [narrow(), windowSize.width, windowSize.height, left()] as const,
  );
  createEffect(
    () => ({ size: size(), anchor: anchor?.(), isOpen: isOpen() }),
    ({ size, anchor, isOpen }, before) => {
      if (!before || before.size === size || !isOpen) return;
      const [isNarrow] = size;
      if (!isNarrow) anchor?.scrollIntoView({ block: "nearest" });
      if (isLeft) return;
      show();
      // An anchored popup gets its height with the next picture.
      requestAnimationFrame(() => requestAnimationFrame(show));
    },
  );
  return (element: HTMLElement) => {
    const look = () => {
      // Turning the phone scrolls, too, and a drawer that comes in is still out of the window.
      if ((currentStep() === "narrow") !== narrow()) return;
      if (element.getAnimations().length) return;
      const focused = document.activeElement;
      isLeft = !!focused && !isSeen(focused);
    };
    // `scroll` does not bubble.
    element.addEventListener("scroll", look, true);
    let isTab = false;
    element.addEventListener(
      "keydown",
      ({ key }) => (isTab = key === "Tab"),
      true,
    );
    element.addEventListener("focusin", () => {
      isLeft = false;
      // UI SDK turns round without scrolling.
      if (isTab && lastInput() === "keyboard") show();
    });
  };
}

function isSeen(one: Element) {
  const { left, top, width, height } = one.getBoundingClientRect();
  return one.contains(
    document.elementFromPoint(left + width / 2, top + height / 2),
  );
}
