import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['./**/*.tsx', '!./ui/**', '!./ohmtools/**'], { query: '?raw', import: 'default', eager: true })

describe('Forced colours (Windows high contrast)', () => {
  it('what is only a coloured shape says how it stays visible, since the browser takes backgrounds away', () => {
    const shapes = Object.entries(sources).flatMap(([file, source]) =>
      Array.from(source.matchAll(/(["'`])((?:(?!\1).)*\bbg-(?:red|warning|foreground)\b(?:(?!\1).)*)\1/g), ([, , classes]) => ({ file, classes })).filter(({ classes }) => /\b(?:size|h|w)-/.test(classes)),
    )
    expect(shapes.length).toBeGreaterThan(5)
    expect(shapes.filter(({ classes }) => !/forced-color/.test(classes))).toEqual([])
  })
})
