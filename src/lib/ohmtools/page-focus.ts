// ohmtools/design: shadcn/src/lib/ohmtools/page-focus.ts (copied by `ohmtools-design add`, do not edit)
const LENGTH = 8;
const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]:not([aria-hidden])";
// A focus the app sets here could open a phone's keyboard.
const TYPED_INTO = "input, select, textarea, [contenteditable]";
const OPEN =
  ":is([role=dialog], [role=alertdialog]):not([data-closed], [inert]), [data-opening]:not([inert])";
const POPUPS =
  "[data-base-ui-portal] :is([role=dialog], [role=alertdialog], [role=menu], [role=listbox])";

let trail: HTMLElement[] = [];
let touched = false;
// The popup the last press began on, `null` for none.
let pressed: Element | null | undefined;
// By the person or the app, not because the element was hidden or taken away.
let left = false;
// What was left just now, in the same commit.
let leaving: EventTarget | null = null;
// The header's button of the panel that closed last: pressed while that was open.
let released: HTMLElement | undefined;
let toggles: MutationObserver | undefined;

const LISTENERS: Record<string, (event: Event) => void> = {
  focusin: (event) => {
    remember(event);
    letTabIn(popupAround(event));
  },
  focusout: ({ target }) => {
    left = (target as Element).getClientRects().length > 0;
    leaving = target;
    queueMicrotask(() => (leaving = null));
  },
  // Safari does not focus a button that is pressed.
  click: remember,
  pointerdown: (event) => {
    touched = (event as PointerEvent).pointerType === "touch";
    pressed = popupAround(event);
  },
  // Not every key: a phone's keyboard sends them, too.
  keydown: (event) => {
    if ((event as KeyboardEvent).key === "Tab") touched = false;
    if ((event as KeyboardEvent).key === "Escape") handToTopPopup(event as KeyboardEvent);
  },
};

export function followFocus(header: Element | null): () => void {
  const listeners = Object.entries(LISTENERS);
  for (const [type, listener] of listeners) document.addEventListener(type, listener, true);
  toggles = new MutationObserver(release);
  if (header) toggles.observe(header, PRESSED);
  return () => {
    for (const [type, listener] of listeners) document.removeEventListener(type, listener, true);
    toggles?.disconnect();
  };
}

const PRESSED = { subtree: true, attributeFilter: ["aria-pressed"], attributeOldValue: true };

function release(changes: readonly MutationRecord[]) {
  for (const { target, oldValue } of changes) {
    const toggle = target as HTMLElement;
    if (oldValue === "true" && toggle.getAttribute("aria-pressed") !== "true") released = toggle;
  }
}

function releasedToggle(): readonly HTMLElement[] {
  // The observer itself may hear of it only after the focus is to go there.
  release(toggles?.takeRecords() ?? []);
  return released ? [released] : [];
}

function remember({ target }: Event) {
  const element = target instanceof Element && target.closest<HTMLElement>(FOCUSABLE);
  if (!element) return;
  left = false;
  if (!element.closest("[data-closed]")) released = undefined;
  trail = [...trail.filter((one) => one !== element), element].slice(-LENGTH);
}

export function focusTrail(): readonly HTMLElement[] {
  return trail;
}

// Of a panel that shows another content now: all of the trail may lie in the one that goes.
export function focusTrailSince(before: readonly HTMLElement[]): readonly HTMLElement[] {
  const older = before.map(builtAnew).filter((one) => one.isConnected && !trail.includes(one));
  return [...older, ...trail];
}

// Base UI takes a popover's controls from Tab as the focus leaves for a question or a list opened in
// it, and does not give them back if the focus returns from an element that is gone.
function letTabIn(popup: Element | null) {
  const taken = popup?.querySelectorAll<HTMLElement>('[data-tabindex][tabindex="-1"]') ?? [];
  for (const one of taken) {
    const before = one.getAttribute("data-tabindex") ?? "";
    // The popup itself, whose own value this is.
    if (before.startsWith("-")) continue;
    one.removeAttribute("data-tabindex");
    if (before) one.setAttribute("tabindex", before);
    else one.removeAttribute("tabindex");
  }
}

// Safari does not focus a button that is pressed, but what lies around it, if anything. Not so where
// the focus is meant to stay in a text while its toolbar is pressed.
export function pressedUnfocused(): boolean {
  const last = trail.at(-1);
  const { activeElement } = document;
  return last !== undefined && activeElement !== last && activeElement?.contains(last) === true;
}

const nothingFocused = () =>
  document.activeElement === null || document.activeElement === document.body;

// What has the focus, or had it until the style sheet hid it.
export function focusedOrHidden(): HTMLElement | null {
  if (!nothingFocused()) return document.activeElement as HTMLElement;
  return left ? null : (trail.at(-1) ?? null);
}

// What had the focus until the commit that runs took it away: Chromium says of it that it was left.
export function focusTakenAway(): HTMLElement | null {
  const last = trail.at(-1);
  if (!last || last.isConnected || !nothingFocused()) return null;
  return left && leaving !== last ? null : last;
}

// With the control used last, which is gone.
export function focusWentAway(): boolean {
  return nothingFocused() && trail.at(-1)?.isConnected === false;
}

// A turn builds a menu's or a popover's trigger anew.
export function builtAnew(one: HTMLElement): HTMLElement {
  const trigger = !one.isConnected && one.getAttribute("data-trigger");
  return (trigger && document.querySelector<HTMLElement>(`[data-trigger="${trigger}"]`)) || one;
}

const lastFirst = (before: readonly HTMLElement[]) => before.map(builtAnew).reverse();

export function returnFocus(before: readonly HTMLElement[]) {
  for (const element of [...lastFirst(before), ...releasedToggle()]) {
    if (!nothingFocused()) return;
    if (!element.matches(TYPED_INTO)) focusInPlace(element);
  }
}

const focusInPlace = (element: HTMLElement) =>
  element.focus({ preventScroll: true, ...(touched && { focusVisible: false }) });

// What a turned phone shows as a page or a sheet had the focus, the sidebar takes it over.
export function takeFocus(sidebar: HTMLElement) {
  if (!nothingFocused()) return;
  const focus = () => {
    if (sidebar.contains(document.activeElement)) return;
    sidebar.tabIndex = -1;
    sidebar.addEventListener("blur", () => sidebar.removeAttribute("tabindex"), { once: true });
    sidebar.focus({ preventScroll: true });
  };
  focus();
  // The sheet that goes gives it to what opened it in a microtask.
  queueMicrotask(focus);
}

const tabbable = (one: HTMLElement) =>
  one.tabIndex >= 0 && !one.matches(":disabled") && one.getClientRects().length > 0;

// Not left to Base UI, which scrolls to it, away from where the popup stood. Turned meanwhile it
// stands somewhere else anyway.
export function focusLastIn(
  popup: HTMLElement | null,
  before: readonly HTMLElement[],
  turned = false,
): boolean {
  const last = lastFirst(before).find(
    (one) => popup?.contains(one) && tabbable(one) && !one.matches(TYPED_INTO),
  );
  if (last) focusInPlace(last);
  if (last && turned) bringIntoSight(last);
  return last !== undefined;
}

// Without a turn Base UI knows itself what had the focus, if anything had it that is not gone by now,
// as a field in the popup that focused itself is, or a button whose own menu has deleted its entry.
export function focusAfter({
  turned,
  turning,
  hidden = false,
  focusBefore,
}: {
  turned: boolean;
  turning?: () => boolean;
  hidden?: boolean;
  focusBefore: readonly HTMLElement[];
}): (closedBy?: string) => HTMLElement | boolean {
  const known = !turned && !hidden && focusBefore.length > 0;
  const opener = () => {
    const under = [...document.querySelectorAll<HTMLElement>(OPEN)].at(-1);
    letTabIn(under ?? null);
    const inside = known ? [] : [...(under?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const usable = (one: HTMLElement) =>
      tabbable(one) && !one.matches(TYPED_INTO) && (!under || under.contains(one));
    const before = [...lastFirst(focusBefore), ...inside, ...releasedToggle()];
    return before.find(usable) ?? under;
  };
  return (closedBy) => {
    if (turning?.()) return false;
    // Base UI returns it in a microtask it queues after this.
    queueMicrotask(() =>
      queueMicrotask(() => {
        const found = opener();
        if (found && nothingFocused()) focusInPlace(found);
      }),
    );
    if (!nothingFocused() && !document.activeElement?.closest("[data-closed]")) return false;
    if (known) return focusBefore.at(-1)?.isConnected !== false;
    const found = opener();
    // Base UI would show a ring after a touch.
    if (!found || !touched || closedBy === "keyboard") return found ?? true;
    focusInPlace(found);
    return false;
  };
}

// Base UI scrolls to the control it focuses, away from a long popup's beginning.
// `true` leaves the choice to Base UI.
export function focusInSight(popup: HTMLElement | null, openedBy: string): HTMLElement | true {
  if (!popup) return true;
  if (openedBy === "touch") return popup;
  const first = firstTabbable(popup);
  const below = (one: HTMLElement) =>
    one.getBoundingClientRect().bottom > popup.getBoundingClientRect().bottom;
  return first && below(first) ? popup : true;
}

type InitialFocus<By> =
  | boolean
  | { readonly current: HTMLElement | null }
  | ((openedBy: By) => HTMLElement | boolean | null | void);

// A field that focuses itself keeps the focus: a popup's content comes just after the popup, when
// Base UI has already looked.
export function unlessFocused<By extends string>(
  popup: { readonly current: HTMLElement | null },
  initialFocus: InitialFocus<By>,
): (openedBy: By) => HTMLElement | boolean | null | void {
  return (openedBy) => {
    if (popup.current?.contains(document.activeElement)) return false;
    if (typeof initialFocus === "function") return initialFocus(openedBy);
    return typeof initialFocus === "boolean" ? initialFocus : initialFocus.current;
  };
}

// Its own scrolling: `scrollIntoView()` would move the page around the scrollers, too.
export function bringIntoSight(element: Element) {
  for (let one = element.parentElement; one && one !== document.body; one = one.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(one).overflowY)) continue;
    const [inner, outer] = [element.getBoundingClientRect(), one.getBoundingClientRect()];
    const by = Math.max(0, inner.bottom - outer.bottom) + Math.min(0, inner.top - outer.top);
    // A dialog that comes in is still a little smaller.
    const top = (by * one.offsetHeight) / outer.height;
    if (by !== 0) one.scrollBy({ top, behavior: "instant" });
  }
}

export const firstTabbable = (inside: HTMLElement) =>
  [...inside.querySelectorAll<HTMLElement>(FOCUSABLE)].find(tabbable);

// Dialogs lie over the other pages, the one opened last on top. Of the others the
// one opened last hides the rest, wherever a turned phone has put them.
export function coverPages(slot: HTMLElement | undefined): HTMLElement | undefined {
  const pages = [...(slot?.children ?? [])] as HTMLElement[];
  const opening = (page: HTMLElement) => Number(page.getAttribute("data-opening"));
  const counted = pages.filter((page) => opening(page) > 0);
  const last = counted.sort((a, b) => opening(a) - opening(b)).at(-1);
  for (const page of counted) page.toggleAttribute("data-covered", page !== last);
  const dialog = pages.filter((page) => page.getAttribute("role") === "dialog").at(-1);
  for (const page of pages)
    page.inert = dialog ? page !== dialog : page !== last && counted.includes(page);
  return dialog ?? last;
}

// Popups keep their Esc from the window or take it with the focus inside them.
export function goesBack(event: KeyboardEvent, page: Element): boolean {
  const target = event.target as Node | null;
  // Safari ends a composition before the keydown, only `keyCode` still tells (WebKit bug 165004).
  const composing = event.isComposing || event.keyCode === 229;
  return (
    event.key === "Escape" &&
    !event.repeat &&
    !event.defaultPrevented &&
    !composing &&
    !page.closest("[inert]") &&
    (page.contains(target) || target === page.ownerDocument.body)
  );
}

// With the focus in no popup every one that is open would take the Esc, not only the one on top.
function handToTopPopup(event: KeyboardEvent) {
  if (event.target !== document.body) return;
  const top = [...document.querySelectorAll<HTMLElement>(POPUPS)]
    .filter((one) => !one.closest("[data-closed], [inert]") && one.getClientRects().length > 0)
    .at(-1);
  if (!top) return;
  event.stopImmediatePropagation();
  if (!top.dispatchEvent(new KeyboardEvent(event.type, event))) event.preventDefault();
}

type ChangeDetails = { reason?: string; event: Event; cancel: () => void };

const popupAround = ({ target }: Event) =>
  target instanceof Element ? target.closest("[data-base-ui-portal]") : null;

// A list closes as it is pressed beside, and the click then meets what lay under it.
const pressedAnother = ({ reason, event }: ChangeDetails) =>
  reason === "outside-press" && pressed !== undefined && popupAround(event) !== pressed;

export function onePopupPerEsc<Details extends ChangeDetails>(
  onOpenChange: (open: boolean, details: Details) => void,
): (open: boolean, details: Details) => void {
  return (open, details) => {
    const { key, repeat } = details.event as KeyboardEvent;
    if (key === "Escape" && repeat) {
      details.cancel();
      // Android's `CloseWatcher` of a drawer takes every Esc that is left.
      details.event.preventDefault();
    } else if (!open && pressedAnother(details)) details.cancel();
    else onOpenChange(open, details);
  };
}
