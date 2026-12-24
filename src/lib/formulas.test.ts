import { describe, expect, it } from 'vitest'
import { DEF, DEFAULTS as C } from '@/lib/constants'
import { filledDigits, fillFormula, FORMULAS, mosfetFormulas, shownFormula, substituted, symbolOf, type Formula } from '@/lib/formulas'
import { sanitize } from '@/lib/limits'
import { spec } from '@/lib/params'
import { QUANTITIES } from '@/lib/quantities'
import { evaluateMosfet, MOSFET_INITIAL } from '@/lib/sims/mosfet'
import { expectRel } from '@/lib/test-utils'
import { bipolarUI } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { junctionUI } from '@/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import { badgeFormula, type Params, type SimUI } from '@/sims/types'

/** The group {…} that starts at i: its content and the index behind it */
function group(t: string, i: number): [string, number] {
  let depth = 0
  for (let k = i; k < t.length; k++) {
    if (t[k] === '{') depth++
    if (t[k] === '}' && --depth === 0) return [t.slice(i + 1, k), k + 1]
  }
  throw new Error(`Unclosed brace: ${t}`)
}

/** Turns a command and the `n` groups behind it (\frac, \sqrt, e^) into what `to` makes of them */
function command(t: string, name: string, n: number, to: (...args: string[]) => string): string {
  for (let i = t.indexOf(`${name}{`); i >= 0; i = t.indexOf(`${name}{`)) {
    const args: string[] = []
    let k = i + name.length
    for (let j = 0; j < n; j++) {
      const [arg, end] = group(t, k)
      args.push(arg)
      k = end
    }
    t = t.slice(0, i) + to(...args) + t.slice(k)
  }
  return t
}

/** The value of the formula with its numbers, read as on the screen */
function valueOf(f: Formula, v: Record<string, number>): number {
  let t = fillFormula(f, (k) => `(${v[k]})`)
    .replaceAll('\\frac1{', '\\frac{1}{')
    .replaceAll('\\ 1\\,\\mathrm{mV}', '1e-3')
    .replaceAll(/\\mathrm K|\\quad|\\,|\{\}|&/g, '')
    .replaceAll(/\\(begin|end)\{aligned\}/g, '')
    .replaceAll('{-}', '-')
    .replaceAll(/\\([bB]ig[lr]?|left|right)(?=[[\]()])/g, '')
    .split(/\\\\ F\(u\)/)[0]
    .replaceAll('\\\\', '')
    .replace(/^.*?(=|\\approx)/, '')
    .replaceAll(']^{1/2}', ')**0.5')
  t = command(t, '\\sqrt', 1, (x) => `Math.sqrt(${x})`)
  t = command(t, 'e^', 1, (x) => `Math.exp(${x})`)
  t = command(t, '10^', 1, (x) => `(10**(${x}))`)
  t = command(t, '\\frac', 2, (a, b) => `((${a})/(${b}))`)
  t = t
    .replaceAll(/\\ln\(\(/g, 'Math.log((')
    .replaceAll(/\|(.*?)\|/g, 'Math.abs($1)')
    .replaceAll(/\\(max|min)/g, 'Math.$1')
    .replaceAll('\\cdot', '*')
    .replaceAll('^2', '**2')
    .replaceAll("F'", 'dF')
    .replaceAll('[', '(')
    .replaceAll(']', ')')
  const s = 2 * v.m * v.UT
  const F = (u: number) => s * Math.log1p(Math.exp(u / s))
  const dF = (u: number) => 1 / (1 + Math.exp(-u / s))
  return Function('F', 'dF', `return ${t}`)(F, dF) as number
}

const cases: [SimUI<never>, Params[]][] = [
  [crystalUI, [{}, { U: -2 }, { ND: 1e15, NA: 3e16, U: 1 }, { material: 'Ge', T: 500 }, { material: 'GaAs', light: 0.5, U: 3 }, { ND: 1.23e17, NA: 1.17e17, T: 120 }, { ND: 1.17e17, NA: 1.23e17, T: 120 }, { T: 50 }, { material: 'AlN', ND: 1e16, NA: 1e17 }, { material: 'AlN', ND: 1e17, NA: 3.234567e16, T: 183.4567 }, { material: 'GaN', T: 100 }, { material: 'AlN', ND: 1e16, NA: 7.77e16, T: 92 }, { material: 'AlN', ND: 1.57e14, NA: 1.7e13, T: 87 }]],
  [
    junctionUI,
    [{}, { U: 0.6 }, { U: -5, ND: 3e16 }, { U: -12, ND: 1e14, Wn: 1e-4 }, { material: 'Ge', T: 400 }, { material: 'GaAs', U: 1 }, { metal: true, U: 0.3 }, { metal: true, U: -8, ND: 1e15 }, { metal: true, material: 'GaN', U: 0.3, T: 258 }, { metal: true, light: 1, U: 0.1749 }, { material: 'GaAs', ND: 1e16, U: 1.3 }, { U: 0.9, T: 351 }, { material: 'Ge', NA: 1.58e14, ND: 3.39e14, T: 405.57, U: -15 }, { material: 'Ge', NA: 7.08e14, ND: 4.5e14, Wp: 3.06e-5, Wn: 1.45e-2, T: 416.37, U: 0, light: 0.32 }],
  ],
  [bipolarUI, (['npn', 'pnp'] as const).flatMap((type) => [{ type }, { type, UBE: 0.65, UCE: 5 }, { type, UBE: -1 }, { type, NB: 1e16, WB: 5.5e-5, UCE: 4 }, { type, NE: 2.3e18, NB: 2.45e17, WB: 1.28e-4, NC: 4.9e17, WC: 0.001, UBE: -0.57, UCE: 7.05 }])],
  [
    mosfetUI,
    (['nfet', 'pfet'] as const).flatMap((type) =>
      [{}, { UGS: 0.35 }, { UGS: 0.36 }, { NK: 3.7e17, T: 364 }, { UGS: -0.5 }, { UGS: 0.4, UDS: 0.05 }, { UDS: 0.1, T: 350 }, { UBS: -1.5, NK: 1e18 }, { L: 0.06e-4, UGS: 0.5 }, { UDS: -0.4 }, { UDS: -0.4, UGS: -0.1 }, { UDS: -0.9, UGS: 0.2 }, { dox: 2e-7, UGS: 2 }, { dox: 4e-7, UGS: -2 }, { UGS: -0.5, UDS: 0.12, T: 320 }, { UGS: -0.5, UDS: -0.12, T: 280 }, { NA: 1.09e15, NK: 4.08e16, dox: 1e-6, L: 2e-4, T: 346.42, UBS: -0.101 }, { NA: 1.68e15, NK: 2.97e16, dox: 7.1e-7, L: 5.26e-5, T: 325.5, UDS: -0.313, UBS: 0.086 }, { NA: 1.22e15, NK: 9.04e15, dox: 1.255e-6, L: 1e-3, T: 309.7, UDS: 2.2, UBS: 0.495 }, { NA: 1.096e17, NK: 1.797e15, dox: 1.83e-6, L: 1e-3, UGS: 1, UDS: -0.05737, UBS: -0.1852 }].map((p) => ({ type, ...p })),
    ),
  ],
] as never

/** Every formula that can be open in one of these states, with its values and the result shown */
function* shown(): Generator<{ key: string; name: string; f: Formula; v: Record<string, number> }> {
  for (const [ui, list] of cases)
    for (const patch of list) {
      const p = sanitize(ui.sim, { ...ui.initial, ...patch } as never, C, ui.initial as never) as Params
      const s = ui.evaluate(p, C)
      const st = s as unknown as { reach?: boolean }
      const constants = C as unknown as Record<string, number>
      const mat = Object.fromEntries(['epsr', 'Wg', 'Ntau', 'PhiB', 'Astar'].map((k) => [k, constants[`${k}_${ui.sim === 'crystal' || ui.sim === 'junction' ? p.material : 'Si'}`]]))
      const v = { ...constants, ...mat, epsox: constants.epsr_SiO2, ...ui.values(s, C) }
      const mirrored = p.type === 'pnp' || p.type === 'pfet'
      const beside = { crystal: [], junction: [st.reach ? 'wReach' : p.metal ? 'wS' : 'w', 'lambda'], bipolar: ['wB', 'LB'], mosfet: ['Eox'] }[ui.sim]
      for (const key of [...ui.rows(s).map((r) => r.formula), ...ui.badges.map((b) => badgeFormula(b, p, s as never)), ...beside])
        yield { key, name: `${key} ${JSON.stringify(patch)}`, f: shownFormula(key, mirrored)!, v }
    }
}

describe('formula of a value', () => {
  it('the numbers filled in give the value shown, in every simulation', () => {
    const seen = new Set<string>()
    for (const { key, name, f, v } of shown()) {
      const want = v[f.result]
      if (!Number.isFinite(want)) continue
      const got = valueOf(f, v)
      // ≈ marks an approximation, which may be a tenth off
      const tol = f.sub.includes('\\approx') ? 0.101 : 1e-3
      expect(Math.abs(got - (key === 'Eox' ? Math.abs(want) : want)), `${name}: ${got} instead of ${want}`).toBeLessThanOrEqual(tol * Math.abs(want) + 1e-20)
      seen.add(key)
    }
    for (const key of ['sigma', 'jCrystal', 'nMaj', 'pMaj', 'nFermi', 'pFermi', 'ni', 'UD', 'w', 'wS', 'Emax', 'EmaxReach', 'j', 'jS', 'Uth', 'UthP', 'Uth0', 'UthP0', 'UthMin', 'UthPMin', 'gmNear', 'gmNearRev', 'gmSat', 'gmSatRev', 'gmTri', 'gmSub', 'jG', 'lambda', 'jEsum', 'jEparts', 'jBdiff', 'jCdiff', 'jCgain'])
      expect([...seen], key).toContain(key)
  })

  it('j_G is a magnitude, the same into the gate as out of it, and its constant has the same unit', () => {
    for (const type of ['nfet', 'pfet'] as const) {
      const s = evaluateMosfet({ ...MOSFET_INITIAL, type, UGS: -2 }, C)
      const v = mosfetUI.values(s, C)
      expect(Math.sign(v.Uox)).toBe(type === 'nfet' ? -1 : 1)
      expect(v.jG).toBeGreaterThan(0)
      expect(valueOf(FORMULAS.jG, { ...C, ...v, Uox: -v.Uox })).toBe(valueOf(FORMULAS.jG, { ...C, ...v }))
      expect(valueOf(FORMULAS.jG, { ...C, ...v, Uox: 0 })).toBe(0)
    }
    expect(DEF.jG0.unit).toBe(QUANTITIES.jG.units[0].label)
  })

  it('even with rounded numbers the thickness in the power of ten gives the j_G shown, wherever the slider stands', () => {
    const f = FORMULAS.jG
    const dox = spec('mosfet', 'dox')
    for (let i = 0; i <= 100; i++) {
      const v = { ...C, ...mosfetUI.values(evaluateMosfet({ ...MOSFET_INITIAL, dox: dox.fromPos(i / 100) as number }, C, { quick: true }), C) }
      expectRel(valueOf(f, Object.fromEntries(f.vars.map(({ key }) => [key, Number(v[key].toPrecision(f.digits ?? 3))]))), v.jG, 0.02)
    }
  })

  it('even with rounded numbers every formula gives the value shown, also with an exponent or a difference of nearly equal numbers', () => {
    const seen = new Map<string, number>()
    for (const { key, name, f, v } of shown()) {
      const want = key === 'Eox' ? Math.abs(v.Eox) : v[f.result]
      if (f.sub.includes('\\approx') || !Number.isFinite(want)) continue
      const digits = filledDigits(f, v, want)
      const got = valueOf(f, { ...v, ...Object.fromEntries(f.vars.map((x) => [x.key, Number(v[x.key].toPrecision(digits))])) })
      expect(Math.abs(got - want), `${name}: ${got} instead of ${want}`).toBeLessThanOrEqual(0.02 * Math.abs(want) + 1e-20)
      seen.set(key, Math.max(digits, seen.get(key) ?? 0))
    }
    // the cases need more than three digits
    for (const key of ['ni', 'nMaj', 'pMaj', 'UD', 'j', 'barrier', 'wB', 'Uth', 'UDSsat', 'jS', 'ID', 'IDP', 'IDrev', 'IDPrev']) expect(seen.get(key), key).toBeGreaterThan(3)
  })

  it('even with rounded numbers the sum of the currents gives the current shown, also when two of them almost cancel', () => {
    for (const type of ['npn', 'pnp'] as const)
      for (const q of [{ UBE: 0 }, { UBE: 0.65, UCE: 5, WB: 0.5e-4 }, { UBE: 0.65, UCE: 0 }, { UBE: 0.5, UCE: 7, NC: 1e17 }, { UBE: -1 }, { UBE: 0.3 }]) {
        const p = { ...bipolarUI.initial, type, ...q }
        const s = bipolarUI.evaluate(p, C)
        const v = bipolarUI.values(s, C) as Record<string, number>
        for (const b of bipolarUI.badges) {
          const f = shownFormula(badgeFormula(b, p, s), type === 'pnp')!
          const digits = filledDigits(f, v, v[f.result])
          const got = valueOf(f, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x.toPrecision(digits))])))
          expectRel(got, v[f.result], 0.1)
        }
      }
  })

  // Measured: three numbers with unit and power of ten are the most that fits into a line at 360 px (328 px in the popover);
  // a fraction counts with its wider half
  it('no line has more than three numbers, so the formula fits on a phone without scrolling', () => {
    const count = (t: string): number => {
      // the type of an exponent is half as wide
      t = command(t, 'e^', 1, (x) => '#'.repeat(Math.ceil(count(x) / 2)))
      t = command(t.replaceAll('\\frac1{', '\\frac{1}{'), '\\frac', 2, (a, b) => '#'.repeat(Math.max(count(a), count(b))))
      return t.split('#').length - 1
    }
    for (const { name, f } of shown()) {
      const rows = fillFormula(f, () => '#').split('\\\\')
      for (const row of rows) expect(count(row), `${name}: ${row}`).toBeLessThanOrEqual(3)
      // with symbols instead of numbers: U_th on a single line is too long even for a desktop (507 px)
      for (const row of f.tex.split('\\\\')) expect(row.replaceAll(/\\[a-zA-Z]+|[{}_^&\\,]/g, '').length, `${name}: ${row}`).toBeLessThanOrEqual(45)
    }
  })

  it('no sign follows an operator, not even with c_T = −2 mV/K, and the 300 K carry their unit as T does', () => {
    for (const key of ['Uth', 'Uth0', 'UthP', 'UthP0']) {
      const sub = fillFormula(FORMULAS[key], (k) => (k === 'cT' ? '-2' : '1'))
      expect(sub, key).not.toMatch(/([+-]|\\cdot)\s*-/)
      expect(sub, key).toContain('300\\,\\mathrm K')
    }
  })

  it('g_m around the threshold: no approximation is more than a tenth off', () => {
    const regions = new Set<string>()
    for (const type of ['nfet', 'pfet'] as const)
      for (const q of [{}, { UDS: 0.05 }, { UDS: -0.5 }, { NA: 1.427e17, NK: 5.811e17, L: 7.386e-6 }]) {
        const at = (UGS: number) => evaluateMosfet({ ...MOSFET_INITIAL, type, ...q, UGS }, C, { quick: true })
        // exactly at the threshold mark (a = 0) and in steps around it
        const threshold = at(0).params.UGS - at(0).a
        for (let d = -0.3; d < 1.5; d = Number((d + 0.02).toFixed(2))) {
          const s = at(threshold + d)
          const key = mosfetFormulas(s).gm
          regions.add(key)
          expectRel(valueOf(shownFormula(key, type === 'pfet')!, mosfetUI.values(s, C)), s.gm, key.startsWith('gmNear') ? 0.005 : 0.101)
          if (Math.abs(d) < 0.011) expect(key).toMatch(/^gmNear/)
        }
      }
    expect([...regions].sort()).toEqual(['gmNear', 'gmNearRev', 'gmSat', 'gmSatRev', 'gmSub', 'gmSubRev', 'gmTri', 'gmTriRev'])
  })
})

describe('symbols of the legend', () => {
  const numbers = (patch = {}) => ({ constants: C, values: { ni: 1.5e10, UBE: 0.65 }, material: 'GaAs', mirrored: false, ...patch })

  it('a constant is that of the material shown; the oxide is always SiO₂', () => {
    expect(symbolOf('q', numbers()).constant?.key).toBe('q')
    expect(symbolOf('Wg', numbers())).toMatchObject({ value: C.Wg_GaAs, constant: DEF.Wg_GaAs })
    expect(symbolOf('epsox', numbers()).constant?.key).toBe('epsr_SiO2')
  })

  it('a quantity has its value and, in the mirrored device, the symbol of its counterpart', () => {
    expect(symbolOf('ni', numbers())).toMatchObject({ value: 1.5e10, constant: null, quantity: 'ni' })
    expect(symbolOf('Ln', numbers({ mirrored: true })).quantity).toBe('Lp')
  })

  it('every one in every formula has a symbol of its own, not its key', () => {
    for (const [key, f] of Object.entries(FORMULAS))
      for (const v of f.vars) for (const material of ['Si', 'GaN']) expect(v.kind === 'const' ? symbolOf(v.key, numbers({ material })).constant : QUANTITIES[symbolOf(v.key, numbers({ material })).quantity as keyof typeof QUANTITIES], `${key} ${v.key}`).toBeTruthy()
  })

  it('the numbers stand in the formula with their units', () => {
    const f: Formula = { result: 'x', tex: '', sub: '{ni} + {gone}', ref: '', vars: [{ key: 'ni', kind: 'computed' }, { key: 'gone', kind: 'computed' }] }
    expect(substituted(f, numbers(), 1)).toBe('1{,}5 \\cdot 10^{10}\\,\\mathrm{cm^{-3}} + gone')
  })
})
