import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { Arranged } from '@/components/bench/arrangements'
import type { PieceName, Pieces } from '@/components/bench/pieces'
import type { BenchLayout } from '@/lib/layout'

// Its place is in the bar at the bottom, which only the whole shell has.
vi.mock('@/components/ohmtools/views', () => ({ ViewControls: ({ children }: { children: ReactNode }) => children }))

const ALWAYS: PieceName[] = ['device', 'dimensions', 'lensRow', 'lens', 'badges', 'sources']
const ENVIRONMENT: PieceName[] = ['temperature', 'tiles', 'links', 'head']
const ALL: PieceName[] = [...ALWAYS, ...ENVIRONMENT, 'setup', 'time', 'guide']

function placed(layout: BenchLayout, timeInHeader: boolean, guide: boolean): string[] {
  const here = Object.fromEntries(ALL.map((name) => [name, <i key={name}>{`<${name}>`}</i>])) as Pieces<ReactNode>
  const html = renderToStaticMarkup(
    <Arranged layout={layout} here={here} timeRow={null} tight={false} timeInHeader={timeInHeader} guide={guide} badges={1} sources={1} gate={false} headCols="" wires={null} />,
  )
  return [...html.matchAll(/&lt;(\w+)&gt;/g)].map((m) => m[1]).sort()
}

describe('Arrangements of the bench', () => {
  it('each has one place for every piece: without one a turn would throw away what is open and typed in it', () => {
    expect(placed('wide', true, false)).toEqual([...ALWAYS, ...ENVIRONMENT].sort())
    expect(placed('compact', false, true)).toEqual([...ALWAYS, ...ENVIRONMENT, 'time', 'guide'].sort())
    expect(placed('sideways', true, true)).toEqual([...ALWAYS, 'setup', 'guide'].sort())
    expect(placed('upright', false, true)).toEqual([...ALWAYS, 'setup', 'time', 'guide'].sort())
  })

  it('the time controls stand on the bench where the header has no room for them', () => {
    expect((['wide', 'sideways'] as const).map((layout) => placed(layout, false, false).includes('time'))).toEqual([true, true])
  })
})
