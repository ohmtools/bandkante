// Numerik ohne Physik: sichere Funktionen für große und kleine Argumente, Nullstellensuche und das
// Tridiagonalsystem. Fehler entstehen nicht durch die Zahlen, sondern an diesen Stellen
// (Abschnitt 8, „Genauigkeit“).

/** ln(1 + eˣ) ohne Überlauf */
export function softplus(x: number): number {
  if (x > 35) return x
  if (x < -35) return Math.exp(x)
  return Math.log1p(Math.exp(x))
}

/** ln(eᵃ + eᵇ) ohne Überlauf */
export function logAdd(a: number, b: number): number {
  if (a === -Infinity) return b
  if (b === -Infinity) return a
  const m = Math.max(a, b)
  return m + Math.log1p(Math.exp(-Math.abs(a - b)))
}

/** eˣ, oben bei 700 begrenzt (dahinter wäre es unendlich) */
export function expClamp(x: number): number {
  return Math.exp(Math.min(700, x))
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x
}

/**
 * Nullstelle von f in [lo, hi] durch Bisektion, höchstens 100 Schritte. f muss an den Enden
 * verschiedene Vorzeichen haben; sonst das Ende mit dem kleineren Betrag.
 */
export function bisect(f: (x: number) => number, lo: number, hi: number, tol: number): number {
  let flo = f(lo)
  const fhi = f(hi)
  if (flo === 0) return lo
  if (fhi === 0) return hi
  if (Math.sign(flo) === Math.sign(fhi)) return Math.abs(flo) < Math.abs(fhi) ? lo : hi
  for (let i = 0; i < 100; i++) {
    const mid = 0.5 * (lo + hi)
    const fm = f(mid)
    if (fm === 0 || hi - lo < tol) return mid
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid
      flo = fm
    } else hi = mid
  }
  return 0.5 * (lo + hi)
}

/**
 * Löst das Tridiagonalsystem a[i]·x[i−1] + b[i]·x[i] + c[i]·x[i+1] = d[i] (Thomas-Algorithmus).
 * a[0] und c[n−1] werden nicht gelesen. Überschreibt c und d.
 */
export function solveTridiagonal(a: Float64Array, b: Float64Array, c: Float64Array, d: Float64Array): Float64Array {
  const n = b.length
  const x = new Float64Array(n)
  c[0] = c[0] / b[0]
  d[0] = d[0] / b[0]
  for (let i = 1; i < n; i++) {
    const m = b[i] - a[i] * c[i - 1]
    c[i] = i < n - 1 ? c[i] / m : 0
    d[i] = (d[i] - a[i] * d[i - 1]) / m
  }
  x[n - 1] = d[n - 1]
  for (let i = n - 2; i >= 0; i--) x[i] = d[i] - c[i] * x[i + 1]
  return x
}

/** Bernoulli-Funktion B(x) = x/(eˣ − 1), stetig bei 0 */
export function bernoulli(x: number): number {
  if (Math.abs(x) < 1e-6) return 1 - x / 2
  if (x > 700) return 0
  return x / Math.expm1(x)
}

/** Lineare Interpolation in einer aufsteigenden Tabelle */
export function interp(xs: ArrayLike<number>, ys: ArrayLike<number>, x: number): number {
  const n = xs.length
  if (n === 0) return NaN
  if (x <= xs[0]) return ys[0]
  if (x >= xs[n - 1]) return ys[n - 1]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= x) lo = mid
    else hi = mid
  }
  const t = (x - xs[lo]) / (xs[hi] - xs[lo])
  return ys[lo] + t * (ys[hi] - ys[lo])
}

/** Zahlen gleichmäßig verteilt, n ≥ 2 */
export function linspace(a: number, b: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1))
}

/** Zahlen logarithmisch verteilt */
export function logspace(a: number, b: number, n: number): number[] {
  const la = Math.log10(a)
  const lb = Math.log10(b)
  return Array.from({ length: n }, (_, i) => 10 ** (la + ((lb - la) * i) / (n - 1)))
}

/** Ob alle Zahlen endlich sind */
export function allFinite(values: Iterable<number>): boolean {
  for (const v of values) if (!Number.isFinite(v)) return false
  return true
}
