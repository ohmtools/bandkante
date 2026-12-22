// ohmtools/design: shadcn/src/lib/ohmtools/page-focus.ts (copied by `ohmtools-design add`, do not edit)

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
    (page.contains(target) || target === page.ownerDocument.body)
  );
}

// From an element outwards to `root`.
export function pathOf(element: Element, root: Element): Element[] {
  const path: Element[] = [];
  for (let at: Element | null = element; at; at = at.parentElement) {
    path.push(at);
    if (at === root) break;
  }
  return path;
}

const CONTROL =
  ':is(a[href], button, input, select, textarea, [tabindex]):not([tabindex="-1"], [disabled])';

// The start of the path, or, when it is gone, the first control of what is left around it.
export function focusAlong(path: readonly Element[]): void {
  for (const place of path) {
    if (!place.isConnected) continue;
    for (const element of [place, ...place.querySelectorAll(CONTROL)]) {
      (element as HTMLElement).focus({ preventScroll: true });
      if (element.ownerDocument.activeElement === element) return;
    }
  }
}
