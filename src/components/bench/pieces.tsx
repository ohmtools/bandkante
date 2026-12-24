import type { ReactNode } from 'react'

import { Kept, KeptHere, useKept, type Keep } from '@/components/ohmtools/kept'

export type PieceName = 'setup' | 'time' | 'temperature' | 'tiles' | 'links' | 'head' | 'guide' | 'device' | 'dimensions' | 'lensRow' | 'lens' | 'badges' | 'sources'

export type Pieces<T> = Record<PieceName, T>

function useKeeps(): Pieces<Keep> {
  return {
    setup: useKept(true),
    time: useKept(true),
    temperature: useKept(true),
    tiles: useKept(true),
    links: useKept(true),
    head: useKept(true),
    guide: useKept(true),
    device: useKept(true),
    dimensions: useKept(true),
    lensRow: useKept(true),
    lens: useKept(true),
    badges: useKept(true),
    sources: useKept(true),
  }
}

/**
 * Every layout of the bench arranges the same pieces otherwise. Built anew by a turn they would lose what is open,
 * typed and focused in them: each is rendered once, and its element moves to where `here` stands now. A piece that
 * is `null` has no place on this layout.
 */
export function usePieces(frame: string, pieces: Pieces<ReactNode>): { here: Pieces<ReactNode>; kept: ReactNode } {
  const keeps = useKeeps()
  const names = Object.keys(pieces) as PieceName[]
  return {
    here: Object.fromEntries(names.map((name) => [name, <KeptHere key={name} keep={keeps[name]} />])) as Pieces<ReactNode>,
    // To stand after the places in the tree: what measures itself is then already where it belongs.
    kept: names.map(
      (name) =>
        pieces[name] !== null && (
          <Kept key={name} keep={keeps[name]} frame={frame} inPlace>
            {pieces[name]}
          </Kept>
        ),
    ),
  }
}
