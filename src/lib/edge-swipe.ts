// Safari and Chrome on touch devices leave the page on a swipe from the screen edge, even while the
// swipe drags a handle. Cancelling `touchstart` stops that; pointer events still arrive.

/** px; the strip where Safari takes the gesture, with some reserve */
export const EDGE_ZONE = 28

function dragSurface(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (getComputedStyle(el).touchAction === 'none') return true
  }
  return false
}

export function guardEdgeSwipes() {
  document.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0]
      if (!t || e.touches.length > 1) return
      const x = t.clientX
      if (x > EDGE_ZONE && x < window.innerWidth - EDGE_ZONE) return
      if (dragSurface(e.target)) e.preventDefault()
    },
    { capture: true, passive: false },
  )
}
