// Safari auf dem iPhone und iPad blättert mit einem Wisch vom linken oder rechten Bildschirmrand eine
// Seite zurück oder vor; Chrome auf Android ebenso. Beginnt ein Ziehen nahe am Rand (der Griff des
// Emitter- oder p-Gebiets liegt dort, ein Regler am Anschlag, der Lesekopf, der Punkt der Landkarte),
// nahm der Browser die Geste und verließ die Seite. Ein `touchstart`, das dort auf einer Fläche zum
// Ziehen (`touch-action: none`) beginnt, wird darum abgefangen: Zeigerereignisse kommen weiter, nur der
// Browser bekommt die Geste nicht. Überall sonst bleibt der Wisch vom Rand, wie er ist.

/** Breite des Streifens an beiden Rändern, in dem Safari die Geste annimmt (mit Reserve) */
export const EDGE_ZONE = 28

/** Ist das Element (oder ein Vorfahr) eine Fläche zum Ziehen? */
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
