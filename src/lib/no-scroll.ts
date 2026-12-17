// Jede Stufe ist eine Ansicht hoch, die Seite scrollt nie (CLAUDE.md, DESIGN.md „App shell“). Mit
// `overflow: hidden` scrollt sie zwar nicht unter dem Finger, aber der Browser verschiebt sie und
// jeden Kasten mit `overflow: hidden` trotzdem, um ein fokussiertes Element zu zeigen: Safari schiebt
// beim Eintippen über der Bildschirmtastatur die ganze Seite hoch und lässt sie danach dort stehen,
// ein Fokus am Rand verschiebt einen abgeschnittenen Kasten. Das hier stellt solche Verschiebungen
// zurück, sobald nichts mehr eingetippt wird (während des Tippens muss das Feld über der Tastatur
// bleiben). Bereiche, die scrollen dürfen (`overflow: auto`), bleiben unberührt.
//
// Dass das Feld über der Tastatur bleibt, darauf ist kein Verlass: weil `html` und `body` nicht
// scrollen, schiebt Safari auf dem iPad die Seite manchmal gar nicht, und das Feld liegt unter der
// Tastatur. Deshalb hebt `liftAboveKeyboard` die Seite während des Tippens selbst um so viel an, wie
// das Feld samt seinem Bereich darunter (`aria-describedby`) unter dem sichtbaren Ausschnitt läge,
// und setzt sie danach zurück. Was Safari selbst schon verschoben hat, zählt mit (`visualViewport`).
// Ein Drawer hebt sich selbst über die Tastatur (`VirtualKeyboardProvider` in `ui/drawer.tsx`).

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

/** Abstand des Felds zum Rand der Tastatur und zum oberen Rand des sichtbaren Ausschnitts */
const KEYBOARD_GAP = 12

/** Wie weit die Seite gerade angehoben ist (px) */
let lift = 0

/** Das fokussierte Feld samt seinem Bereich und seinen Fehlern (ValueField), ohne Anheben */
function fieldBox(): { top: number; bottom: number } | null {
  if (!editing()) return null
  const a = document.activeElement as HTMLElement
  if (a.closest('[data-slot="drawer-popup"]')) return null
  const r = a.getBoundingClientRect()
  let top = r.top
  let bottom = r.bottom
  for (const id of (a.getAttribute('aria-describedby') ?? '').split(/\s+/)) {
    const d = id ? document.getElementById(id) : null
    if (!d) continue
    const dr = d.getBoundingClientRect()
    top = Math.min(top, dr.top)
    bottom = Math.max(bottom, dr.bottom)
  }
  return { top: top + lift, bottom: bottom + lift }
}

function liftAboveKeyboard() {
  const vv = window.visualViewport
  const box = fieldBox()
  let next = 0
  if (vv && box) {
    const visibleTop = vv.offsetTop + KEYBOARD_GAP
    const visibleBottom = vv.offsetTop + vv.height - KEYBOARD_GAP
    // nur so weit, dass das Feld oben nicht aus dem Ausschnitt rutscht
    if (box.bottom > visibleBottom) next = Math.max(0, Math.min(box.bottom - visibleBottom, box.top - visibleTop))
  }
  next = Math.round(next)
  if (next === lift) return
  lift = next
  document.body.style.translate = lift ? `0 ${-lift}px` : ''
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
        // das Feld ist mit seinem Bereich mitgewandert
        requestAnimationFrame(liftAboveKeyboard)
        return
      }
      if (el) resetElement(el)
      else resetPage()
    },
    { capture: true, passive: true },
  )
  const settle = () =>
    requestAnimationFrame(() => {
      liftAboveKeyboard()
      if (editing()) return
      resetPage()
      for (const el of moved) resetElement(el)
      moved.clear()
    })
  // Feld fokussiert (die Tastatur kommt erst danach: dann `resize` des Ausschnitts), Tastatur zu
  // (Feld verlassen), Fenster oder sichtbarer Ausschnitt geändert, getippt (der
  // Fehler unter dem Feld macht den Bereich höher)
  document.addEventListener('focusin', settle)
  document.addEventListener('focusout', settle)
  document.addEventListener('input', settle, true)
  window.addEventListener('resize', settle)
  window.visualViewport?.addEventListener('resize', settle)
  // Safari verschiebt den Ausschnitt selbst (auch beim Zoomen: dann nur anheben, nicht zurückstellen)
  window.visualViewport?.addEventListener('scroll', () => requestAnimationFrame(liftAboveKeyboard))
}
