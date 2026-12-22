import { describe, expect, it } from 'vitest'
import { DEFAULTS as C } from '@/lib/constants'
import { fillFormula, FORMULAS, shownFormula, type Formula } from '@/lib/formulas'
import { sanitize } from '@/lib/limits'
import { bipolarUI } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { junctionUI } from '@/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import { badgeFormula, type Params, type SimUI } from '@/sims/types'

/** Die Gruppe {…}, die bei i beginnt: Inhalt und die Stelle dahinter */
function group(t: string, i: number): [string, number] {
  let depth = 0
  for (let k = i; k < t.length; k++) {
    if (t[k] === '{') depth++
    if (t[k] === '}' && --depth === 0) return [t.slice(i + 1, k), k + 1]
  }
  throw new Error(`Klammer offen: ${t}`)
}

/** Ein Befehl mit `n` Gruppen dahinter (\frac, \sqrt, e^) wird zu dem, was `to` daraus macht */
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

const cases: [SimUI<never>, Params[]][] = [
  [crystalUI, [{}, { U: -2 }, { ND: 1e15, NA: 3e16, U: 1 }, { material: 'Ge', T: 500 }, { material: 'GaAs', light: 0.5, U: 3 }, { ND: 1.23e17, NA: 1.17e17, T: 120 }]],
  [
    junctionUI,
    [{}, { U: 0.6 }, { U: -5, ND: 3e16 }, { U: -12, ND: 1e14, Wn: 1e-4 }, { material: 'Ge', T: 400 }, { material: 'GaAs', U: 1 }, { metal: true, U: 0.3 }, { metal: true, U: -8, ND: 1e15 }],
  ],
  [bipolarUI, (['npn', 'pnp'] as const).flatMap((type) => [{ type }, { type, UBE: 0.65, UCE: 5 }, { type, UBE: -1 }])],
  [
    mosfetUI,
    (['nfet', 'pfet'] as const).flatMap((type) =>
      [{}, { UGS: 0.35 }, { UGS: -0.5 }, { UGS: 0.4, UDS: 0.05 }, { UDS: 0.1, T: 350 }, { UBS: -1.5, NK: 1e18 }, { L: 0.06e-4, UGS: 0.5 }, { UDS: -0.4 }, { UDS: -0.4, UGS: -0.1 }, { UDS: -0.9, UGS: 0.2 }].map((p) => ({ type, ...p })),
    ),
  ],
] as never

/** Jede Formel, die in einem dieser Zustände offen stehen kann, mit ihren Werten */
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
      for (const key of [...ui.rows(s).map((r) => r.formula), ...ui.badges.map((b) => badgeFormula(b, p)), ...beside])
        yield { key, name: `${key} ${JSON.stringify(patch)}`, f: shownFormula(key, mirrored)!, v }
    }
}

describe('Formel zum Wert', () => {
  // Gemessen: drei Zahlen mit Einheit und Zehnerpotenz sind das meiste, was bei 360 px (328 px im Popover)
  // in eine Zeile passt; ein Bruch zählt mit seiner breiteren Hälfte
  it('keine Zeile mit mehr als drei Zahlen: die Formel passt ohne Scrollen aufs Telefon', () => {
    const count = (t: string): number => {
      // im Exponenten ist die Schrift halb so breit
      t = command(t, 'e^', 1, (x) => '#'.repeat(Math.ceil(count(x) / 2)))
      t = command(t.replaceAll('\\frac1{', '\\frac{1}{'), '\\frac', 2, (a, b) => '#'.repeat(Math.max(count(a), count(b))))
      return t.split('#').length - 1
    }
    for (const { name, f } of shown()) {
      const rows = fillFormula(f, () => '#').split('\\\\')
      for (const row of rows) expect(count(row), `${name}: ${row}`).toBeLessThanOrEqual(3)
      // mit den Zeichen statt der Zahlen: U_th war in einer Zeile auch am Rechner zu lang (507 px)
      for (const row of f.tex.split('\\\\')) expect(row.replaceAll(/\\[a-zA-Z]+|[{}_^&\\,]/g, '').length, `${name}: ${row}`).toBeLessThanOrEqual(45)
    }
  })

  it('kein Vorzeichen folgt auf ein Rechenzeichen, auch nicht bei c_T = −2 mV/K', () => {
    for (const key of ['Uth', 'Uth0', 'UthP', 'UthP0']) {
      const sub = fillFormula(FORMULAS[key], (k) => (k === 'cT' ? '-2' : '1'))
      expect(sub, key).not.toMatch(/([+-]|\\cdot)\s*-/)
      // die 300 K tragen ihre Einheit wie T
      expect(sub, key).toContain('300\\,\\mathrm K')
    }
  })
})
