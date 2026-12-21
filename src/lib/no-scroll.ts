// Even with `overflow: hidden`, browsers scroll the page and clipped boxes to show a focused field, and
// Safari leaves the page there after the keyboard closes.

const editing = () => {
  const a = document.activeElement
  return !!a && a instanceof HTMLElement && (a.isContentEditable || a.matches('input, textarea, select'))
}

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
  document.addEventListener('focusout', settle)
  window.addEventListener('resize', settle)
  window.visualViewport?.addEventListener('resize', settle)
}
