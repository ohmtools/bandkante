// ohmtools/design: solid/src/components/ohmtools/popup-focus.ts (copied by `ohmtools-design add`, do not edit)
import { controlsIn, opensKeyboard } from "~/lib/ohmtools/controls";
import { lastInput } from "~/lib/ohmtools/last-used";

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
  if (!control || !isInSight(control, scroller)) return scroller;
  // It would open the keyboard, which covers the popup.
  return lastInput() === "touch" && opensKeyboard(control) ? scroller : control;
}

const isInSight = (one: Element, scroller: Element) =>
  one.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().bottom;

const PICKED = "[aria-checked=true], [aria-selected=true]";

/** The picked entry of a list, scrolled to the middle */
export function scrollToPicked(list: HTMLElement) {
  const picked = list.querySelector<HTMLElement>(PICKED);
  const scroller = picked && scrollerOf(picked);
  if (!scroller) return undefined;
  const [entry, all] = [
    picked.getBoundingClientRect(),
    scroller.getBoundingClientRect(),
  ];
  scroller.scrollTop += entry.top - all.top - (all.height - entry.height) / 2;
  return picked;
}
