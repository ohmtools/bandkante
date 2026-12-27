const EDGE = 8;
const GAP = 4;

const placed = new WeakSet<HTMLElement>();

/** Safari before 26 knows no anchors and leaves the box on its field: then it gets the place that `.typed-range` says. */
export function keepBeside(box: HTMLElement, field: HTMLElement) {
  const at = field.getBoundingClientRect();
  const own = box.getBoundingClientRect();
  const isBeside =
    Math.abs(own.top - at.bottom - GAP) < 1 ||
    Math.abs(at.top - own.bottom - GAP) < 1;
  if (isBeside && !placed.has(box)) return;
  placed.add(box);
  const hasRoom = at.bottom + GAP + own.height <= innerHeight;
  const right = Math.min(innerWidth - at.right, innerWidth - own.width - EDGE);
  Object.assign(box.style, {
    top: hasRoom ? `${at.bottom + GAP}px` : "auto",
    bottom: hasRoom ? "auto" : `${innerHeight - at.top + GAP}px`,
    left: "auto",
    right: `${Math.max(EDGE, right)}px`,
  });
}
