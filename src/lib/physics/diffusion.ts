// Drift und Diffusion der Minoritäten (oder ambipolar) auf einem Gitter über x (Abschnitt 8,
// „Zeitabhängige Diffusion“ und „Genauigkeit“):
//
//   ∂c/∂t = −∂F/∂x − c/τ + g(x),   F = v·c − D·∂c/∂x
//
// mit dem Fluss nach Scharfetter-Gummel zwischen zwei Punkten (sonst schwingt die Lösung mit Feld
// und wird negativ), implizitem Euler-Verfahren in der Zeit und dem Tridiagonalsystem. Der stationäre
// Zustand ist derselbe Schritt mit unendlichem Zeitschritt.
import { bernoulli, clamp, solveTridiagonal } from '@/lib/physics/numeric'

export type Boundary = { kind: 'value'; value: number } | { kind: 'flux'; flux: number }

export type Transport = {
  /** Diffusionskonstante in cm²/s */
  D: number
  /** Driftgeschwindigkeit in cm/s (positiv: in Richtung +x) */
  v: number
  /** Lebensdauer in s */
  tau: number
  /** Erzeugung je Punkt in cm⁻³s⁻¹ (oder null) */
  g: Float64Array | null
}

/**
 * Gitter über [0, length] mit mindestens 1000 Punkten und höchstens 1/20 von `shortest`
 * Abstand; `shortest` ist die kürzeste Länge (ohne Feld L, mit Feld 1/(1/L + E/U_T)). Höchstens
 * 40 000 Punkte.
 */
export function makeGrid(length: number, shortest: number, minPoints = 1000): Float64Array {
  const n = clamp(Math.ceil((20 * length) / shortest), minPoints, 40000)
  const x = new Float64Array(n + 1)
  for (let i = 0; i <= n; i++) x[i] = (length * i) / n
  // (length·n)/n ist nicht immer genau length: der letzte Punkt läge sonst jenseits des Kontakts
  x[n] = length
  return x
}

/**
 * Gitter über [0, length], fein am Anfang (x = 0, der Rand der RLZ) und nach außen gröber: der erste
 * Abstand ist 1/20 der kürzesten Länge, höchstens `maxPoints` Abstände. Reicht das gleichmäßig, ist
 * es gleichmäßig (wie `makeGrid`). Für die Vorgänge, die viele Zeitschritte rechnen.
 */
export function gradedGrid(length: number, shortest: number, maxPoints = 1500): Float64Array {
  const h0 = shortest / 20
  if (length / h0 <= maxPoints) return makeGrid(length, shortest, 400)
  const n = maxPoints
  // h_i = h0·rⁱ mit Σ h_i = length: r aus (rⁿ − 1)/(r − 1) = length/h0
  const target = length / h0
  const sum = (r: number) => (r === 1 ? n : (r ** n - 1) / (r - 1))
  let lo = 1
  let hi = 2
  while (sum(hi) < target) hi *= 2
  for (let k = 0; k < 80; k++) {
    const mid = 0.5 * (lo + hi)
    if (sum(mid) < target) lo = mid
    else hi = mid
  }
  const r = 0.5 * (lo + hi)
  const x = new Float64Array(n + 1)
  let h = h0
  for (let i = 1; i <= n; i++) {
    x[i] = x[i - 1] + h
    h *= r
  }
  const scale = length / x[n]
  for (let i = 0; i <= n; i++) x[i] *= scale
  x[n] = length
  return x
}

function edgeCoeffs(x: Float64Array, t: Transport) {
  const n = x.length
  const alpha = new Float64Array(n - 1)
  const beta = new Float64Array(n - 1)
  for (let i = 0; i < n - 1; i++) {
    const h = x[i + 1] - x[i]
    const P = (t.v * h) / t.D
    alpha[i] = (t.D / h) * bernoulli(-P)
    beta[i] = (t.D / h) * bernoulli(P)
  }
  return { alpha, beta }
}

function volume(x: Float64Array, i: number): number {
  const n = x.length
  if (i === 0) return (x[1] - x[0]) / 2
  if (i === n - 1) return (x[n - 1] - x[n - 2]) / 2
  return (x[i + 1] - x[i - 1]) / 2
}

/**
 * Ein Schritt um dt (Infinity: stationär) von `prev` aus. Randbedingungen links (x = 0) und rechts
 * (x = length): fester Wert oder Fluss in Richtung +x.
 */
export function diffusionStep(
  x: Float64Array,
  t: Transport,
  left: Boundary,
  right: Boundary,
  prev: Float64Array | null,
  dt: number,
): Float64Array {
  const n = x.length
  const { alpha, beta } = edgeCoeffs(x, t)
  const a = new Float64Array(n)
  const b = new Float64Array(n)
  const c = new Float64Array(n)
  const d = new Float64Array(n)
  const inv = Number.isFinite(dt) ? 1 / dt : 0
  for (let i = 0; i < n; i++) {
    const V = volume(x, i)
    const old = prev && inv ? prev[i] : 0
    const gi = t.g ? t.g[i] : 0
    b[i] = V * inv + V / t.tau
    d[i] = V * inv * old + V * gi
    if (i > 0) {
      a[i] = -alpha[i - 1]
      b[i] += beta[i - 1]
    }
    if (i < n - 1) {
      c[i] = -beta[i]
      b[i] += alpha[i]
    }
  }
  if (left.kind === 'value') {
    b[0] = 1
    c[0] = 0
    d[0] = left.value
  } else d[0] += left.flux
  if (right.kind === 'value') {
    a[n - 1] = 0
    b[n - 1] = 1
    d[n - 1] = right.value
  } else d[n - 1] -= right.flux
  return solveTridiagonal(a, b, c, d)
}

/** Stationäre Lösung */
export function diffusionSteady(x: Float64Array, t: Transport, left: Boundary, right: Boundary): Float64Array {
  return diffusionStep(x, t, left, right, null, Infinity)
}

/**
 * Fluss in Richtung +x am linken oder rechten Rand, aus der Bilanz der halben Zelle am Rand; mit
 * `prev` und dt für einen Zeitschritt.
 */
export function boundaryFlux(
  x: Float64Array,
  t: Transport,
  sol: Float64Array,
  side: 'left' | 'right',
  prev: Float64Array | null = null,
  dt = Infinity,
): number {
  const n = x.length
  const { alpha, beta } = edgeCoeffs(x, t)
  const inv = Number.isFinite(dt) && prev ? 1 / dt : 0
  if (side === 'left') {
    const V = volume(x, 0)
    const F = alpha[0] * sol[0] - beta[0] * sol[1]
    const dcdt = inv ? (sol[0] - (prev as Float64Array)[0]) * inv : 0
    return F + V * (dcdt + sol[0] / t.tau - (t.g ? t.g[0] : 0))
  }
  const V = volume(x, n - 1)
  const F = alpha[n - 2] * sol[n - 2] - beta[n - 2] * sol[n - 1]
  const dcdt = inv ? (sol[n - 1] - (prev as Float64Array)[n - 1]) * inv : 0
  return F - V * (dcdt + sol[n - 1] / t.tau - (t.g ? t.g[n - 1] : 0))
}

/** Integral über das Gitter (Trapez) */
export function integrate(x: Float64Array, y: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < x.length - 1; i++) s += 0.5 * (y[i] + y[i + 1]) * (x[i + 1] - x[i])
  return s
}
