import { expect } from 'vitest'

/**
 * Relativer Vergleich: toBeCloseTo prüft absolut und lässt bei 10⁻¹³ A alles durch (Abschnitt 14,
 * „Genauigkeit“).
 */
export function expectRel(actual: number, expected: number, tol = 0.03) {
  expect(Number.isFinite(actual), `${actual} ist nicht endlich`).toBe(true)
  const err = Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-300)
  expect(err, `${actual} statt ${expected} (Abweichung ${(err * 100).toPrecision(3)} %)`).toBeLessThanOrEqual(tol)
}
