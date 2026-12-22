import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Track } from '@/components/bench/track'
import { TooltipProvider } from '@/components/ui/tooltip'

describe('Track of a slider', () => {
  it('marks every button on it as part of the slider: a press on any other place closes the open formula', () => {
    const mark = { pos: 0.5, name: 'U_th', label: 'U_th: Regler dorthin setzen', onSelect: () => {} }
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <Track pos={0.2} onChange={() => {}} label="Gate" valueText="0 V" marks={[mark, { ...mark, pos: 0.7 }]} />
      </TooltipProvider>,
    )
    const buttons = html.match(/<button[^>]*>/g) ?? []
    expect(buttons).toHaveLength(2)
    for (const b of buttons) expect(b).toContain('data-mark')
    expect(html).toContain('role="slider"')
  })

  it('shows the keyboard focus with an outline in forced colours, which take the shadow of the ring away', () => {
    const html = renderToStaticMarkup(<Track pos={0.2} onChange={() => {}} label="Gate" valueText="0 V" />)
    expect(html).toContain('group-focus-visible/track:ring-3')
    expect(html).toContain('forced-colors:group-focus-visible/track:outline-2')
  })
})
