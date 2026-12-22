import { APP_SLUG } from '@/lib/app'

const PREFIX = `${APP_SLUG}:`

// functions, because the mere access throws while storage is blocked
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
    /* no storage, e.g. private mode */
  }
}

/**
 * WebKit may drop the storage events of a page kept in the history, so its return counts as a change, too.
 * Never write back what was read: two tabs with different versions of the app would answer each other forever.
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
