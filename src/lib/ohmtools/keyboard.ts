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

type Box = { top: number; bottom: number };

// With its description, and alone for when the two do not fit together.
function fieldBoxes(): Box[] {
  const field = typing();
  // A drawer stands above the keyboard on its own.
  if (!field || field.closest('[data-slot="drawer-popup"]')) return [];
  const alone = field.getBoundingClientRect();
  let { top, bottom } = alone;
  for (const id of (field.getAttribute("aria-describedby") ?? "").split(/\s+/)) {
    const described = id ? document.getElementById(id) : null;
    if (!described) continue;
    const r = described.getBoundingClientRect();
    if (!r.height) continue;
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  }
  return [{ top, bottom }, alone].map((box) => ({
    top: box.top + lift,
    bottom: box.bottom + lift,
  }));
}

function update() {
  const viewport = window.visualViewport;
  let next = 0;
  if (viewport && viewport.scale === 1) {
    const top = viewport.offsetTop + GAP;
    const bottom = viewport.offsetTop + viewport.height - GAP;
    const covered = document.documentElement.clientHeight - viewport.offsetTop - viewport.height;
    const box = fieldBoxes().find((one) => one.bottom - one.top <= bottom - top);
    if (box && box.bottom > bottom) {
      next = Math.max(0, Math.min(box.bottom - bottom, box.top - top, covered));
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
