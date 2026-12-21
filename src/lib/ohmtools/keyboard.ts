// ohmtools/design: shadcn/src/lib/ohmtools/keyboard.ts (copied by `ohmtools-design add`, do not edit)

const GAP = 12;

let lift = 0;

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

function fieldBox(): { top: number; bottom: number } | null {
  const field = typing();
  // A drawer stands above the keyboard on its own.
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

// Safari on the iPad often leaves the focused field under the on-screen
// keyboard: specs/app-shell.md, "App shell".
export function keepFieldsAboveKeyboard(): void {
  const later = () => requestAnimationFrame(update);
  document.addEventListener("focusin", later);
  document.addEventListener("focusout", later);
  // Typing can bring up an error, which makes the field's description taller.
  document.addEventListener("input", later, true);
  document.addEventListener("scroll", later, { capture: true, passive: true });
  window.addEventListener("resize", later);
  window.visualViewport?.addEventListener("resize", later);
  window.visualViewport?.addEventListener("scroll", later);
}
