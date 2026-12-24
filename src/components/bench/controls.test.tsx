import type { ReactElement, ReactNode } from 'react'
import { describe, expect, it } from 'vitest'

import { Thermometer } from '@/components/bench/controls'
import { ValueField } from '@/components/bench/fields'
import { Track } from '@/components/bench/track'

type Parent = ReactElement<{ children?: ReactNode }>

/** The elements around it and which child each is: what React goes by to keep it */
function placeOf(type: unknown, node: ReactNode, place = ''): string | undefined {
  const children = Array.isArray(node) ? (node as ReactNode[]) : [node]
  for (const [i, child] of children.entries()) {
    const { type: is, props } = (child || {}) as Partial<Parent>
    if (is === type) return `${place}${i}`
    const found = props?.children && placeOf(type, props.children, `${place}${i} ${String(is)} `)
    if (found) return found
  }
}

describe('Thermometer', () => {
  it('has its field and its slider at the same place in both layouts, or a turn would close the field one types in', () => {
    const [upright, horizontal] = [false, true].map((lying) => Thermometer({ sim: 'junction', params: { T: 300 }, setParams: () => {}, marks: [], horizontal: lying }))
    for (const type of [ValueField, Track]) {
      expect(placeOf(type, upright)).toBeDefined()
      expect(placeOf(type, upright)).toBe(placeOf(type, horizontal))
    }
  })
})
