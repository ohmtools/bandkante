// ohmtools/design: shadcn/src/lib/ohmtools/page-focus.ts (copied by `ohmtools-design add`, do not edit)
const LENGTH = 8;
const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]:not([aria-hidden])";
// A focus the app sets here could open a phone's keyboard.
const TYPED_INTO = "input, select, textarea, [contenteditable]";

let trail: HTMLElement[] = [];
let touched = false;

const LISTENERS: Record<string, (event: Event) => void> = {
  focusin: remember,
  // Safari does not focus a button that is pressed.
  click: remember,
  pointerdown: (event) => (touched = (event as PointerEvent).pointerType === "touch"),
  // Not every key: a phone's keyboard sends them, too.
  keydown: (event) => {
    if ((event as KeyboardEvent).key === "Tab") touched = false;
  },
};

export function followFocus(): () => void {
  const listeners = Object.entries(LISTENERS);
  for (const [type, listener] of listeners) document.addEventListener(type, listener, true);
  return () => {
    for (const [type, listener] of listeners) document.removeEventListener(type, listener, true);
  };
}

function remember({ target }: Event) {
  const element = target instanceof Element && target.closest<HTMLElement>(FOCUSABLE);
  if (element) trail = [...trail.filter((one) => one !== element), element].slice(-LENGTH);
}

export function focusTrail(): readonly HTMLElement[] {
  return trail;
}

export function returnFocus(before: readonly HTMLElement[]) {
  const nothing = () => document.activeElement === null || document.activeElement === document.body;
  for (const element of [...before].reverse()) {
    if (!nothing()) return;
    if (element.matches(TYPED_INTO)) continue;
    element.focus({ preventScroll: true, ...(touched && { focusVisible: false }) });
  }
}

// Dialogs lie over the other pages, the one opened last on top.
export function coverPages(slot: HTMLElement | undefined): HTMLElement | undefined {
  const pages = [...(slot?.children ?? [])] as HTMLElement[];
  const top = pages.filter((page) => page.getAttribute("role") === "dialog").at(-1);
  for (const page of pages) page.inert = top !== undefined && page !== top;
  return top;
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
