// Schwere Rechnungen im Hintergrund: ein Worker für die gespeicherten Lösungen, einer für die
// Landkarte (laufen parallel). Gibt es keine Worker (oder fällt einer aus), rechnet das Hauptprogramm.
import { computeMap, type MapJob } from '@/lib/mapgrid'
import { computeStored, type StoredJob } from '@/lib/stored'
import type { Transient } from '@/lib/transient'
import type { WorkerIn, WorkerOut } from '@/lib/worker'

function spawn(): Worker | null {
  if (typeof Worker === 'undefined') return null
  try {
    return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return null
  }
}

type StoredRequest = { id: number; job: StoredJob; done: (tr: Transient | null) => void }

/**
 * Gespeicherte Lösungen: immer nur eine Rechnung zugleich; kommt währenddessen ein neuer Auftrag
 * (Ziehen eines Reglers), ersetzt er den wartenden. Veraltete Ergebnisse verwirft der Aufrufer an
 * der Nummer.
 */
class StoredClient {
  private worker: Worker | null | undefined
  private running: StoredRequest | null = null
  private waiting: StoredRequest | null = null
  private seq = 0

  request(job: StoredJob, done: (tr: Transient | null) => void): number {
    const req = { id: ++this.seq, job, done }
    if (this.running) this.waiting = req
    else this.run(req)
    return req.id
  }

  private run(req: StoredRequest) {
    this.running = req
    if (this.worker === undefined) {
      this.worker = spawn()
      this.worker?.addEventListener('message', (e: MessageEvent<WorkerOut>) => e.data.kind === 'stored' && this.finish(e.data.id, e.data.tr))
      this.worker?.addEventListener('error', () => this.fail())
    }
    if (this.worker) this.worker.postMessage({ kind: 'stored', id: req.id, job: req.job } satisfies WorkerIn)
    else window.setTimeout(() => this.finish(req.id, safeStored(req.job)), 0)
  }

  private finish(id: number, tr: Transient | null) {
    const req = this.running
    if (!req || req.id !== id) return
    this.running = null
    req.done(tr)
    const next = this.waiting
    this.waiting = null
    if (next) this.run(next)
  }

  /** Worker ausgefallen: ab jetzt im Hauptprogramm, der laufende Auftrag noch einmal */
  private fail() {
    this.worker?.terminate()
    this.worker = null
    const req = this.running
    this.running = null
    if (req) this.run(req)
  }
}

function safeStored(job: StoredJob): Transient | null {
  try {
    return computeStored(job)
  } catch {
    return null
  }
}

/** Landkarte: der jüngste Auftrag bricht den laufenden ab */
class MapClient {
  private worker: Worker | null | undefined
  private seq = 0
  private current = 0
  private job: MapJob | null = null
  private onCells: ((cells: string[], done: boolean) => void) | null = null

  start(job: MapJob, onCells: (cells: string[], done: boolean) => void): () => void {
    const id = ++this.seq
    this.current = id
    this.job = job
    this.onCells = onCells
    if (this.worker === undefined) {
      this.worker = spawn()
      this.worker?.addEventListener('message', (e: MessageEvent<WorkerOut>) => {
        const d = e.data
        if (d.kind === 'map' && d.id === this.current) this.onCells?.(d.cells, d.done)
      })
      // Worker ausgefallen: ab jetzt im Hauptprogramm, die laufende Karte noch einmal (sonst bliebe
      // sie leer, bis sich Achsen oder Parameter ändern)
      this.worker?.addEventListener('error', () => {
        this.worker?.terminate()
        this.worker = null
        if (this.current && this.job && this.onCells) this.local(this.current, this.job, this.onCells)
      })
    }
    if (this.worker) this.worker.postMessage({ kind: 'map', id, job } satisfies WorkerIn)
    else this.local(id, job, onCells)
    return () => {
      if (this.current !== id) return
      this.current = 0
      this.job = null
      this.onCells = null
      this.worker?.postMessage({ kind: 'mapStop' } satisfies WorkerIn)
    }
  }

  private local(id: number, job: MapJob, onCells: (cells: string[], done: boolean) => void) {
    void computeMap(job, (cells, done) => id === this.current && onCells(cells, done), () => id !== this.current)
  }
}

export const storedClient = new StoredClient()
export const mapClient = new MapClient()
