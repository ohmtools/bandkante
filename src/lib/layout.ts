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
 * Quer, breit, aber unter 700 px hoch: das iPad quer in Safari mit Tab- und Favoritenleiste (etwa
 * 1194 × 660). Die Stufe ist dort `compact` (`wide` verlangt 700 px Höhe), die Werkbank hochkant
 * (Zeile mit Thermometer oben) wäre aber höher als das Fenster. Solche Fenster bekommen die Werkbank
 * der breiten Stufe (Umgebung als Spalte links, Zeitsteuerung im Header, Anleitung als Spalte rechts);
 * Messung und Landkarte bleiben Blätter von rechts. Unter 600 px gilt `short:` (Bauelement und Linse
 * nebeneinander).
 */
export const LOW_WIDE_QUERY = '(width >= 64rem) and (height >= 600px) and (height < 700px)'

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
