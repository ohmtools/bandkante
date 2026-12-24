import { describe, expect, it } from 'vitest'

import { DEFAULTS as C } from '@/lib/constants'
import { axisCore, mapCell, mapJob, NX, NY } from '@/lib/mapgrid'
import { SIMS } from '@/lib/sims'
import { INITIALS, UIS } from '@/sims'

const jobs = SIMS.flatMap((sim) => UIS[sim].mapPairs.map(([x, y]) => ({ sim, axes: [x, y] as [string, string], params: INITIALS[sim], constants: C })))

describe('the job of a map', () => {
  it('stays the same while the point moves along the axes, or every drag would compute it anew', () => {
    for (const job of jobs) {
      const [ax, ay] = [axisCore(job.sim, job.axes[0], job.axes[1]), axisCore(job.sim, job.axes[1], job.axes[0])]
      const moved = ay.set(ax.set(job.params, ax.fromPos(0.7, C)), ay.fromPos(0.6, C))
      expect(JSON.stringify(mapJob({ ...job, params: moved })), `${job.sim} ${job.axes}`).toBe(JSON.stringify(mapJob(job)))
    }
  })

  it('is another one with every other setting', () => {
    const job = { sim: 'junction' as const, axes: ['U', 'ND'] as [string, string], params: INITIALS.junction, constants: C }
    expect(mapJob({ ...job, params: { ...job.params, T: 350 } })).not.toEqual(mapJob(job))
  })

  it('computes the same cells', () => {
    for (const job of jobs) {
      const [cell, same] = [mapCell(job), mapCell(mapJob(job))]
      for (let k = 0; k < NX * NY; k += 97) expect(same(k), `${job.sim} ${job.axes} ${k}`).toBe(cell(k))
    }
  })
})
