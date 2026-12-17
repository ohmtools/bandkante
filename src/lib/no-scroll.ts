// Jede Stufe ist eine Ansicht hoch, die Seite scrollt nie (CLAUDE.md, DESIGN.md „App shell“). Mit
// `overflow: hidden` scrollt sie zwar nicht unter dem Finger, aber der Browser verschiebt sie und
// jeden Kasten mit `overflow: hidden` trotzdem, um ein fokussiertes Element zu zeigen: Safari schiebt
// beim Eintippen über der Bildschirmtastatur die ganze Seite hoch und lässt sie danach dort stehen,
// ein Fokus am Rand verschiebt einen abgeschnittenen Kasten. Das hier stellt solche Verschiebungen
// zurück, sobald nichts mehr eingetippt wird (während des Tippens muss das Feld über der Tastatur
// bleiben, darum hebt `keepFieldsAboveKeyboard` aus `@/lib/ohmtools/keyboard` die Seite dann an,
// wo Safari es nicht tut). Bereiche, die scrollen dürfen (`overflow: auto`), bleiben unberührt.

const editing = () => {
  const a = document.activeElement
  return !!a && a instanceof HTMLElement && (a.isContentEditable || a.matches('input, textarea, select'))
}

/** Kann der Kasten nur durch Skript oder Fokus scrollen (abgeschnitten, nicht scrollbar)? */
function clipped(el: Element): { x: boolean; y: boolean } {
  const st = getComputedStyle(el)
  const hidden = (v: string) => v === 'hidden' || v === 'clip'
  return { x: hidden(st.overflowX), y: hidden(st.overflowY) }
}

function resetElement(el: Element) {
  if (!(el instanceof HTMLElement) || (el.scrollLeft === 0 && el.scrollTop === 0)) return
  const c = clipped(el)
  if (c.x && el.scrollLeft !== 0) el.scrollLeft = 0
  if (c.y && el.scrollTop !== 0) el.scrollTop = 0
}

function resetPage() {
  if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0)
  for (const el of [document.documentElement, document.body]) {
    if (el.scrollLeft !== 0 || el.scrollTop !== 0) {
      el.scrollLeft = 0
      el.scrollTop = 0
    }
  }
}

export function keepPageInPlace() {
  // Kästen, die während des Tippens verschoben wurden: danach zurück
  const moved = new Set<Element>()
  document.addEventListener(
    'scroll',
    (e) => {
      const t = e.target
      const el = t === document || t === document.documentElement || t === document.body ? null : (t as Element)
      if (editing()) {
        if (el) moved.add(el)
        return
      }
      if (el) resetElement(el)
      else resetPage()
    },
    { capture: true, passive: true },
  )
  const settle = () =>
    requestAnimationFrame(() => {
      if (editing()) return
      resetPage()
      for (const el of moved) resetElement(el)
      moved.clear()
    })
  // Tastatur zu (Feld verlassen), Fenster oder sichtbarer Ausschnitt geändert
  document.addEventListener('focusout', settle)
  window.addEventListener('resize', settle)
  window.visualViewport?.addEventListener('resize', settle)
}
