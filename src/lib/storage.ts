// Lokal gemerkt (Abschnitt 7): offene Seitenleisten, gewählte Linse und Diagramm, geänderte
// Konstanten und die Geschwindigkeiten je Simulation. Ohne Speicher (privater Modus) bleibt alles
// beim Standard.
import { APP_SLUG } from '@/lib/app'

const PREFIX = `${APP_SLUG}:`

export function load<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (raw === null) return fallback
    const v: unknown = JSON.parse(raw)
    return valid(v) ? v : fallback
  } catch {
    return fallback
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    /* Speicher nicht verfügbar */
  }
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const isString = (v: unknown): v is string => typeof v === 'string'
