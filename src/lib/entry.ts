/**
 * Tippen in einem Feld, dessen Zahl sofort wirkt. Gültiges gilt mit jedem Zeichen. Was nicht (mehr) gilt,
 * wird gar nicht übernommen, auch nicht sein gültiger Anfang (die 3 von 30, die 0,4 von 0,4x): sofort
 * gilt wieder der Wert vom Beginn. Beim Verlassen gibt es darum nichts mehr zurückzustellen, gleich ob
 * mit Enter, Tab, einem Druck auf den Regler, der dann selbst schon zieht, oder weil das Feld mit Drawer,
 * Seitenleiste oder Simulation verschwindet.
 */
export function liveEntry() {
  let applied = false
  const cancel = (restore: () => void) => {
    if (!applied) return
    applied = false
    restore()
  }
  return {
    /** Ein Feld wird betreten: noch gilt nichts Getipptes */
    begin: () => {
      applied = false
    },
    /** Nach jedem Zeichen; `apply` übernimmt die Eingabe, null: unlesbar oder außerhalb */
    typed: (apply: (() => void) | null, restore: () => void) => {
      if (!apply) return cancel(restore)
      applied = true
      apply()
    },
    /** Esc: zurück auf den Beginn, wenn etwas Getipptes gilt */
    cancel,
  }
}
