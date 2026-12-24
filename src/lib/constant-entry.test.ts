import { describe, expect, it } from 'vitest'

import { constantWarning, readConstant, shownConstant, withConstant } from '@/lib/constant-entry'
import { DEF, DEFS, valueWarnings, withChanges } from '@/lib/constants'

describe('a constant in its field', () => {
  it('what the field shows of a default is read back as the default', () => {
    for (const d of DEFS) {
      const v = readConstant(d, shownConstant(d, d.value))
      expect(typeof v, d.key).toBe('number')
      expect(Math.abs((v as number) - d.value), d.key).toBeLessThanOrEqual(5e-6 * Math.abs(d.value))
    }
  })

  it('says why it takes something not', () => {
    const d = DEF.Wg_Si
    expect(readConstant(d, 'much')).toBe('notANumber')
    expect(readConstant(d, String((d.max / d.scale) * 10))).toBe('limitError')
  })
})

describe('the changed constants', () => {
  it('hold no default, neither typed nor taken back', () => {
    const changes = withConstant({ q: 2e-19 }, 'Wg_Si', 1.1)
    expect(changes).toEqual({ q: 2e-19, Wg_Si: 1.1 })
    expect(withConstant(changes, 'Wg_Si', DEF.Wg_Si.value)).toEqual({ q: 2e-19 })
    expect(withConstant(changes, 'Wg_Si', null)).toEqual({ q: 2e-19 })
    expect(changes.Wg_Si).toBe(1.1)
  })
})

describe('the warning beside a constant', () => {
  const warning = (changes: Record<string, number>, key: string) => constantWarning(withChanges(changes), DEF[key])

  it('stands nowhere at the defaults', () => {
    for (const d of DEFS) expect(constantWarning(withChanges({}), d), d.key).toBeNull()
  })

  it('names the range of trust first, then the order, and only at a constant that was changed', () => {
    expect(warning({ Wg_Si: DEF.Wg_Si.min }, 'Wg_Si')).toBe('trust')
    const swapped = { UZener: DEF.UAval.value }
    expect(warning(swapped, 'UZener')).toBe('order')
    expect(warning(swapped, 'UAval')).toBeNull()
    const [lowest] = DEF.muMaxN_Si.trust
    expect(warning({ muMaxN_Si: lowest, muMinN_Si: lowest }, 'muMaxN_Si')).toBe('mobility')
  })

  it('stands exactly where the header counts one', () => {
    for (const d of DEFS)
      for (const v of [d.min, d.max, d.trust[0], d.trust[1]]) {
        const c = withChanges({ [d.key]: v })
        expect(constantWarning(c, d) !== null, `${d.key} ${v}`).toBe(valueWarnings(c).includes(d.key))
      }
  })
})
