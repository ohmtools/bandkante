// Lokal gemerkt (Abschnitt 7): offene Seitenleisten, gewählte Linse und Diagramm, geänderte
// Konstanten, die Schatten und die Geschwindigkeiten je Simulation. Nur für diesen Tab
// (`tabStore`, bis er schließt) die Parameter aller Simulationen: in der Adresse steht nur die
// sichtbare. Ohne Speicher (privater Modus) bleibt alles beim Standard.
import { APP_SLUG } from '@/lib/app'

const PREFIX = `${APP_SLUG}:`

// Als Funktion: schon der Zugriff kann werfen (Speicher gesperrt)
type Store = () => Storage
const deviceStore: Store = () => localStorage
export const tabStore: Store = () => sessionStorage

export function load<T>(key: string, fallback: T, valid: (v: unknown) => v is T, store = deviceStore): T {
  try {
    const raw = store().getItem(PREFIX + key)
    if (raw === null) return fallback
    const v: unknown = JSON.parse(raw)
    return valid(v) ? v : fallback
  } catch {
    return fallback
  }
}

export function save(key: string, value: unknown, store = deviceStore) {
  try {
    store().setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    /* Speicher nicht verfügbar */
  }
}

/**
 * Meldet, wenn ein anderer Tab einen dieser Werte ändert (oder den Speicher leert). Eine Seite aus dem
 * Verlauf (Zurück) lief inzwischen nicht und bekam die Meldungen nicht unbedingt (WebKit): dann auch,
 * sonst überschriebe ihre nächste Änderung, was der andere Tab gespeichert hat. Das Gelesene nie
 * zurückschreiben: zwei Tabs mit verschiedenen Fassungen antworteten einander sonst endlos.
 */
export function onOtherTab(keys: readonly string[], changed: () => void): () => void {
  const listen = (e: StorageEvent) => {
    if (e.key === null || keys.some((k) => e.key === PREFIX + k)) changed()
  }
  const restored = (e: PageTransitionEvent) => {
    if (e.persisted) changed()
  }
  window.addEventListener('storage', listen)
  window.addEventListener('pageshow', restored)
  return () => {
    window.removeEventListener('storage', listen)
    window.removeEventListener('pageshow', restored)
  }
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
