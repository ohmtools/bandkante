import { expect } from 'vitest'

/** toBeCloseTo compares absolutely, so at 10⁻¹³ A it lets everything pass */
export function expectRel(actual: number, expected: number, tol = 0.03) {
  expect(Number.isFinite(actual), `${actual} is not finite`).toBe(true)
  const err = Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-300)
  expect(err, `${actual} instead of ${expected} (off by ${(err * 100).toPrecision(3)} %)`).toBeLessThanOrEqual(tol)
}
