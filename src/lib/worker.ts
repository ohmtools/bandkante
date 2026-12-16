// Web Worker für die schweren Rechnungen: gespeicherte Lösungen der Vorgänge (bis ~0,4 s) und die
// Landkarte (1536 Zellen). So bleiben Regler, Bild und Teilchen flüssig, während gerechnet wird.
import { computeMap, type MapJob } from '@/lib/mapgrid'
import { computeStored, transferables, type StoredJob } from '@/lib/stored'

export type WorkerIn = { kind: 'stored'; id: number; job: StoredJob } | { kind: 'map'; id: number; job: MapJob } | { kind: 'mapStop' }
export type WorkerOut =
  | { kind: 'stored'; id: number; tr: ReturnType<typeof computeStored>; error?: string }
  | { kind: 'map'; id: number; cells: string[]; done: boolean }

const ctx = self as unknown as { postMessage: (m: WorkerOut, t?: Transferable[]) => void; onmessage: ((e: MessageEvent<WorkerIn>) => void) | null }

// Nur die jüngste Karte zählt: ein neuer Auftrag bricht die laufende ab
let mapId = -1

ctx.onmessage = (e) => {
  const msg = e.data
  if (msg.kind === 'stored') {
    try {
      const tr = computeStored(msg.job)
      ctx.postMessage({ kind: 'stored', id: msg.id, tr }, transferables(tr))
    } catch (err) {
      ctx.postMessage({ kind: 'stored', id: msg.id, tr: null, error: String(err) })
    }
  } else if (msg.kind === 'map') {
    const id = msg.id
    mapId = id
    void computeMap(
      msg.job,
      (cells, done) => {
        if (mapId === id) ctx.postMessage({ kind: 'map', id, cells, done })
      },
      () => mapId !== id,
    )
  } else mapId = -1
}
