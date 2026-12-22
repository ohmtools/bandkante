import type { KeyboardEvent, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Handle } from '@/components/bench/sim-root'
import { Track } from '@/components/bench/track'
import type { Frame } from '@/lib/frame'
import { spec } from '@/lib/params'
import { bipolarUI } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { junctionUI } from '@/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import type { SimUI } from '@/sims/types'

type Keys = { onKeyDown: (e: KeyboardEvent) => void }

function pressed(render: () => ReactElement<Keys>, key: string, modifier = {}): boolean {
  let props: Keys | undefined
  const Probe = () => {
    const el = render()
    props = el.props
    return el
  }
  renderToStaticMarkup(<Probe />)
  let taken = false
  props!.onKeyDown({ key, ...modifier, preventDefault: () => (taken = true) } as unknown as KeyboardEvent)
  return taken
}

describe('keys of the handles in the device', () => {
  const handles = ([crystalUI, junctionUI, bipolarUI, mosfetUI] as SimUI<unknown>[]).flatMap((ui) => ui.handles.map((h) => ({ ui, h, sp: spec(ui.sim, h.key) })))
  const press = ({ ui, h }: (typeof handles)[number], v: number, key: string, modifier = {}) => {
    let to: number | null = null
    const taken = pressed(
      () => Handle({ ui, h, params: { ...ui.initial, [h.key]: v }, setParams: (p) => (to = p[h.key] as number), frame: { zones: [] } as unknown as Frame }) as ReactElement<Keys>,
      key,
      modifier,
    )
    expect(taken).toBe(to !== null)
    return to
  }

  it('are those of the slider with the same value, also from a value between two steps', () => {
    for (const x of handles) {
      for (const pos of [0, 0.03, 0.5, 0.5037, 1]) {
        for (const key of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']) {
          let slider: number | null = null
          const v = x.sp.fromPos(pos)
          pressed(
            () => (Track({ pos: x.sp.toPos(v), step: x.sp.step, onChange: (p) => (slider = x.sp.fromPos(p)), label: '', valueText: '' }) as ReactElement<{ children: [ReactElement<Keys>] }>).props.children[0],
            key,
          )
          expect(slider).not.toBeNull()
          expect(press(x, v, key), `${x.ui.sim} ${x.h.key} ${pos} ${key}`).toBe(slider)
        }
      }
    }
  })

  it('leave a key with Alt, Ctrl or Cmd to the guide and the browser, and Tab to the focus', () => {
    for (const x of handles) {
      const v = x.sp.fromPos(0.5)
      for (const modifier of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
        for (const key of ['ArrowRight', 'PageUp', 'Home']) expect(press(x, v, key, modifier)).toBeNull()
      }
      expect(press(x, v, 'Tab')).toBeNull()
    }
  })
})
