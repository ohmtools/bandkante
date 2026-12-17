// Layout der App, das die Elementgruppen des Designs nicht mitbringen. Die Stufen stehen in
// `@/lib/ohmtools/steps` (`useStep()`).

/** Breit genug für die Formelzeile über dem Plot (Tailwinds `lg:`, hängt nur an der Breite) */
export const LG_QUERY = '(width >= 64rem)'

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
