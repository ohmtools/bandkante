import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import type { StoredJob } from '@/lib/stored'
import { CRYSTAL_INITIAL } from '@/lib/sims/crystal'
import type { WorkerIn } from '@/lib/worker'

class FakeWorker extends EventTarget {
  static all: FakeWorker[] = []
  posted: WorkerIn[] = []
  constructor() {
    super()
    FakeWorker.all.push(this)
  }
  postMessage(m: WorkerIn) {
    this.posted.push(m)
  }
  terminate() {}
  answer(id: number) {
    this.dispatchEvent(new MessageEvent('message', { data: { kind: 'stored', id, tr: null } }))
  }
  crash() {
    this.dispatchEvent(new Event('error'))
  }
}

const job = (light: number): StoredJob => ({ sim: 'crystal', from: CRYSTAL_INITIAL, to: { ...CRYSTAL_INITIAL, light }, constants: C })

describe('computations in the workers', () => {
  beforeEach(() => {
    FakeWorker.all = []
    vi.resetModules()
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('window', globalThis)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('while one job runs, a newer one replaces the waiting one, so dragging a slider piles up nothing', async () => {
    const { storedClient } = await import('@/lib/compute')
    const done = vi.fn()
    const ids = [0.1, 0.2, 0.3].map((light) => storedClient.request(job(light), done))
    const [worker] = FakeWorker.all
    worker.answer(ids[0])
    worker.answer(ids[2])
    expect(worker.posted.map((m) => 'id' in m && m.id)).toEqual([ids[0], ids[2]])
    expect(done).toHaveBeenCalledTimes(2)
  })
  it('a job whose worker crashes is computed again on the main thread', async () => {
    const { storedClient } = await import('@/lib/compute')
    const result = new Promise((done) => storedClient.request(job(0.5), done))
    FakeWorker.all[0].crash()
    expect(await result).not.toBeNull()
  })
  it('so is a map, or it would stay empty until its axes change', async () => {
    const { mapClient } = await import('@/lib/compute')
    const cells = await new Promise<string[]>((resolve) => {
      mapClient.start({ sim: 'crystal', axes: ['T', 'ND'], params: CRYSTAL_INITIAL, constants: C }, (c, done) => done && resolve(c))
      FakeWorker.all[0].crash()
    })
    expect(cells.every(Boolean)).toBe(true)
  })
})
