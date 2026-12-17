// ohmtools/design: shadcn/src/lib/ohmtools/keyboard.ts (copied by `ohmtools-design add`, do not edit)

// Keeps the field being typed in above the on-screen keyboard. The keyboard
// covers the page rather than resizing it (`interactive-widget=resizes-visual`,
// specs/app-shell.md), and the page is one viewport tall and never scrolls
// (DESIGN.md, "App shell"). Safari is meant to move the page so a focused
// field shows above the keyboard, but on the iPad it often does not, and the
// person types blind (found in bandkante, 2026-12-17). So while a field has
// the focus and the keyboard would cover it, the whole page is lifted (a
// `translate` on `<body>`) just enough to show the field with what describes
// it (`aria-describedby`: a range, an error), and drops back when the focus
// leaves or the keyboard goes. What the browser has shifted itself counts
// (`visualViewport`). Not lifted: a field in a drawer (`DrawerContent` stands
// above the keyboard itself), one taller than what the keyboard leaves (a
// long text area: lifting cannot show it, the app shortens it instead) and
// anything while the page is zoomed. Call once, at the start.

// Space between the field and the keyboard, and the top of what shows.
const GAP = 12;

// How far the page is lifted now, px.
let lift = 0;

// Inputs without a keyboard of their own.
const NO_KEYBOARD = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function typing(): HTMLElement | null {
  const a = document.activeElement;
  if (!(a instanceof HTMLElement)) return null;
  const field =
    a.isContentEditable ||
    a instanceof HTMLTextAreaElement ||
    (a instanceof HTMLInputElement && !NO_KEYBOARD.has(a.type));
  return field ? a : null;
}

// The focused field with what describes it, as it would be without the lift.
function fieldBox(): { top: number; bottom: number } | null {
  const field = typing();
  if (!field || field.closest('[data-slot="drawer-popup"]')) return null;
  let { top, bottom } = field.getBoundingClientRect();
  for (const id of (field.getAttribute("aria-describedby") ?? "").split(/\s+/)) {
    const described = id ? document.getElementById(id) : null;
    if (!described) continue;
    const r = described.getBoundingClientRect();
    if (!r.height) continue;
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  }
  return { top: top + lift, bottom: bottom + lift };
}

function update() {
  const viewport = window.visualViewport;
  const box = fieldBox();
  let next = 0;
  if (viewport && box && viewport.scale === 1) {
    const top = viewport.offsetTop + GAP;
    const bottom = viewport.offsetTop + viewport.height - GAP;
    if (box.bottom > bottom && box.bottom - box.top <= bottom - top) {
      next = Math.max(0, Math.min(box.bottom - bottom, box.top - top));
    }
  }
  next = Math.round(next);
  if (next === lift) return;
  lift = next;
  document.body.style.translate = lift ? `0 ${-lift}px` : "";
}

export function keepFieldsAboveKeyboard(): void {
  const later = () => requestAnimationFrame(update);
  // A field focused (the keyboard comes after: then the viewport's resize),
  // left, typed in (an error makes its description taller), moved with a
  // scrolling area; the keyboard, the window or the visible part changed.
  document.addEventListener("focusin", later);
  document.addEventListener("focusout", later);
  document.addEventListener("input", later, true);
  document.addEventListener("scroll", later, { capture: true, passive: true });
  window.addEventListener("resize", later);
  window.visualViewport?.addEventListener("resize", later);
  window.visualViewport?.addEventListener("scroll", later);
}
