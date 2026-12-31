const EDGE = 8;
const GAP = 4;

/**
 * Puts the box below its field, right edges in line, above it where there is no room: wholly in what the on-screen
 * keyboard leaves of the window. By script, as CSS anchors know nothing of the keyboard, and Safari has them from 26 on.
 */
export function putBeside(box: HTMLElement, field: HTMLElement) {
  const at = field.getBoundingClientRect();
  const { width, height } = box.getBoundingClientRect();
  const seen = window.visualViewport!;
  const below = at.bottom + GAP;
  const hasRoom = below + height <= seen.offsetTop + seen.height;
  const left = Math.min(at.right, innerWidth - EDGE) - width;
  box.style.top = `${hasRoom ? below : at.top - GAP - height}px`;
  box.style.left = `${Math.max(EDGE, left)}px`;
}
