// Layout der App, das die Elementgruppen des Designs nicht mitbringen. Die Stufen stehen in
// `@/lib/ohmtools/steps` (`useStep()`).

/**
 * Seitenabstand des Inhalts: 16 px auf dem Telefon, 24 px ab `compact:`, mindestens die Safe Area
 * (die Kamera eines Telefons quer), wie im Header von `AppShell`.
 */
export const GUTTER =
  'pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] compact:pr-[max(1.5rem,env(safe-area-inset-right))] compact:pl-[max(1.5rem,env(safe-area-inset-left))]'

/**
 * Seitenleisten (breit): wo sie anfangen und wie weit man sie ziehen kann (`Panel width`); die
 * gezogene Breite bleibt auf dem Gerät (`Panel storageKey`). Die Messung braucht Platz für ihr
 * Diagramm, die Landkarte mit den Achsenmenüs untereinander weniger.
 */
export const PANEL_WIDTHS = {
  measure: { min: 280, max: 560, initial: 330 },
  map: { min: 300, max: 560, initial: 360 },
  guide: { min: 280, max: 480, initial: 340 },
} as const

/**
 * Stufen der Zeitsteuerung, je knapper der Platz: 0 alles (Schritte, Pause, Geschwindigkeit mit Tacho
 * und Pfeil), 1 der Knopf der Geschwindigkeit nur mit dem Verhältnis, 2 auch ohne die Schritte (dann im
 * Popover der Geschwindigkeit), 3 nicht an diesem Ort. Die Schritte weichen zuletzt: man braucht sie.
 */
export type TimeLevel = 0 | 1 | 2 | 3

/** Breite von Tacho und Pfeil samt Abständen im Knopf der Geschwindigkeit, zuletzt gemessen */
let trimWidth = 42

/**
 * Breiten der Zeitsteuerung auf den Stufen 0, 1 und 2, aus dem, was gerade steht (die Knöpfe sind
 * gleich groß, nur der Text des Verhältnisses ändert sich); `null`, solange sie nirgends steht.
 */
export function timeWidths(): [number, number, number] | null {
  const pause = document.querySelector('[data-time-pause]')
  const speed = document.querySelector('[data-time-speed]')
  if (!pause || !speed) return null
  const p = pause.getBoundingClientRect().width
  const trim = speed.querySelectorAll('[data-time-trim]')
  if (trim.length) {
    const gap = parseFloat(getComputedStyle(speed).columnGap || '0')
    trimWidth = Array.from(trim).reduce((w, e) => w + e.getBoundingClientRect().width + gap, 0)
  }
  const s = speed.getBoundingClientRect().width + (trim.length ? 0 : trimWidth)
  // drei Knöpfe mit 4 px Abstand, 4 px bis zur Geschwindigkeit
  const full = 3 * p + 2 * 4 + 4 + s
  return [full, full - trimWidth, full - trimWidth - 2 * (p + 4)]
}

/**
 * Was die Zeile des Headers der Zeitsteuerung lässt. `content` ist ihr Inhalt, `others` die Knöpfe rechts
 * samt Strich und Abständen der Zeitsteuerung, `hang` ihr Überstand in den Rand (-mr-2). Bricht die Shell
 * um, statt zu schrumpfen (`wraps`, alles außer quer), gilt ihre Rechnung, die den Überstand nicht als
 * Platz zählt: sonst hielte die Zeitsteuerung eine Stufe, mit der die Tabs in eine zweite Zeile fallen.
 */
export function headerRoom(w: { content: number; brand: number; views: number; gap: number; others: number; hang: number; wraps: boolean }): number {
  return w.content - w.brand - w.views - w.gap - w.others + (w.wraps ? 0 : w.hang)
}

/**
 * Die erste Stufe, die in `room` passt. Darf die Zeitsteuerung woandershin (`canLeave`), steht sie
 * hier nur mit ihren Schritten (Stufe 0 oder 1), sonst 3; sonst zur Not ohne sie (2).
 */
export function pickTimeLevel(widths: readonly number[], room: number, canLeave: boolean): TimeLevel {
  for (let i = 0; i < (canLeave ? 2 : 3); i++) if (widths[i] <= room + 0.5) return i as TimeLevel
  return canLeave ? 3 : 2
}

/**
 * Stellen für Kästen in einer Zeile der Breite `room`: jeder bleibt auf seiner Wunschstelle `home`
 * (linke Kante), außer er stieße an den Nachbarn (Abstand `gap`) oder ragte hinaus. Erst schieben sie
 * sich von links nach rechts, dann vom rechten Rand zurück; so bleiben sie auch rechts in der Zeile.
 */
export function spread(home: readonly number[], widths: readonly number[], room: number, gap: number): number[] {
  const x = [...home]
  for (let i = 0; i < x.length; i++) x[i] = Math.max(x[i], i ? x[i - 1] + widths[i - 1] + gap : 0)
  for (let i = x.length - 1; i >= 0; i--) x[i] = Math.min(x[i], (i < x.length - 1 ? x[i + 1] - gap : room) - widths[i])
  return x
}
