// Gemeinsame Gleichungen der vier Simulationen (Abschnitt 8). Jede Funktion bekommt die Konstanten
// aus dem Register; keine physikalische Konstante steht hier als Zahl. Einheiten: cm, s, V, A, eV, K,
// cm⁻³.
import { cv, type Constants, type Material } from '@/lib/constants'
import { bisect, logAdd } from '@/lib/physics/numeric'

export type Carrier = 'n' | 'p'

/** U_T = k·T/q in V (zugleich k·T in eV) */
export function thermalVoltage(c: Constants, T: number): number {
  return (cv(c, 'k') * T) / cv(c, 'q')
}

export type MaterialState = {
  material: Material
  T: number
  UT: number
  Wg: number
  epsr: number
  /** N_L und N_V bei T, mit Abgleichfaktor */
  NL: number
  NV: number
  /** ln n_i, auch wenn n_i selbst unter die kleinste Zahl fällt */
  lnNi: number
  ni: number
}

/** n_i, N_L, N_V und U_T eines Materials bei T (S. 34–44); SiO₂ hat n_i = 0. */
export function materialAt(c: Constants, material: Material, T: number): MaterialState {
  const UT = thermalVoltage(c, T)
  const Wg = cv(c, 'Wg', material)
  // ε_r von AlN braucht keine Rechnung (AlN gibt es nur als Stab ohne RLZ)
  const epsr = material === 'AlN' ? NaN : cv(c, 'epsr', material)
  if (material === 'SiO2') {
    return { material, T, UT, Wg, epsr, NL: 0, NV: 0, lnNi: -Infinity, ni: 0 }
  }
  const f = cv(c, 'match', material)
  const t32 = (T / 300) ** 1.5
  const NL = cv(c, 'NL', material) * f * t32
  const NV = cv(c, 'NV', material) * f * t32
  const lnNi = 0.5 * (Math.log(NL) + Math.log(NV)) - Wg / (2 * UT)
  return { material, T, UT, Wg, epsr, NL, NV, lnNi, ni: Math.exp(lnNi) }
}

/**
 * Dichten im Gleichgewicht bei vollständiger Ionisation (Simulation 2 bis 4): n·p = n_i², auch
 * wenn n_i die Dotierung erreicht.
 */
export function fullIonization(ni: number, ND: number, NA: number): { n: number; p: number } {
  const half = (ND - NA) / 2
  const root = Math.sqrt(half * half + ni * ni)
  if (half >= 0) {
    const n = half + root
    return { n, p: n > 0 ? (ni * ni) / n : 0 }
  }
  const p = -half + root
  return { n: p > 0 ? (ni * ni) / p : 0, p }
}

export type Neutral = {
  /** W_F − W_V in eV */
  eta: number
  n: number
  p: number
  lnN: number
  lnP: number
  /** ionisierte Donatoren und Akzeptoren */
  NDp: number
  NAm: number
  /** Abstände der Niveaus zur Bandkante nach der Schrumpfung durch die Dotierung */
  dWD: number
  dWA: number
}

/** Abstand eines Störstellenniveaus, geschrumpft mit der Dotierung; 0: alles ionisiert */
export function levelDepth(c: Constants, base: 'dWD' | 'dWA', material: Material, N: number): number {
  const d = cv(c, base, material)
  const Nion = cv(c, 'Nion')
  if (N >= Nion) return 0
  return d * (1 - Math.cbrt(N / Nion))
}

/**
 * Fermi-Niveau aus der Neutralität n + N_A⁻ = p + N_D⁺ (S. 49–53), durch Bisektion im
 * Logarithmus: liefert Ausfrieren, Erschöpfung, Eigenleitung und Kompensation.
 */
export function neutrality(c: Constants, m: MaterialState, ND: number, NA: number): Neutral {
  if (m.material === 'SiO2') {
    return { eta: m.Wg / 2, n: 0, p: 0, lnN: -Infinity, lnP: -Infinity, NDp: 0, NAm: 0, dWD: 0, dWA: 0 }
  }
  const kT = m.UT
  const dWD = levelDepth(c, 'dWD', m.material, ND)
  const dWA = levelDepth(c, 'dWA', m.material, NA)
  // Der gebundene Zustand verschwindet mit seinem Abstand: g schrumpft im selben Maß bis 0 bei N_ion.
  // Sonst bliebe knapp darunter die Besetzung g·n/N_L, und n spränge dort (GaAs auf das Fünffache)
  const gD = (cv(c, 'gD') * dWD) / cv(c, 'dWD', m.material)
  const gA = (cv(c, 'gA') * dWA) / cv(c, 'dWA', m.material)
  const lnNL = Math.log(m.NL)
  const lnNV = Math.log(m.NV)
  const lnND = ND > 0 ? Math.log(ND) : -Infinity
  const lnNA = NA > 0 ? Math.log(NA) : -Infinity
  // ln N_D⁺ = ln N_D − ln(1 + g·e^((W_F − W_D)/kT)), W_D − W_V = W_g − ΔW_D
  const yD = (eta: number) => Math.log(gD) + (eta - (m.Wg - dWD)) / kT
  const yA = (eta: number) => Math.log(gA) + (dWA - eta) / kT
  const lnNDp = (eta: number) => (dWD === 0 ? lnND : lnND - logAdd(0, yD(eta)))
  const lnNAm = (eta: number) => (dWA === 0 ? lnNA : lnNA - logAdd(0, yA(eta)))
  const lnn = (eta: number) => lnNL - (m.Wg - eta) / kT
  const lnp = (eta: number) => lnNV - eta / kT
  // positive Seite minus negative Seite, im Logarithmus; fällt mit η
  let g = (eta: number) => logAdd(lnp(eta), lnNDp(eta)) - logAdd(lnn(eta), lnNAm(eta))
  if (ND > 0 && Math.abs(ND - NA) <= 1e-6 * (ND + NA)) {
    // N_D ≈ N_A: n und p verschwinden neben den fast gleichen Ionen, g wäre über einen weiten Bereich
    // genau 0. Dieselbe Neutralität ohne die Ionen, mit den neutralen Störstellen N⁰ = N − N^±:
    // p + N_A⁰ + (N_D − N_A) = n + N_D⁰. Nur hier: beim Ausfrieren höbe sich dafür N⁰ gegen N auf
    const lnND0 = (eta: number) => (dWD === 0 ? -Infinity : lnND + yD(eta) - logAdd(0, yD(eta)))
    const lnNA0 = (eta: number) => (dWA === 0 ? -Infinity : lnNA + yA(eta) - logAdd(0, yA(eta)))
    const dD = Math.log(Math.max(ND - NA, 0))
    const dA = Math.log(Math.max(NA - ND, 0))
    g = (eta) => logAdd(logAdd(lnp(eta), lnNA0(eta)), dD) - logAdd(logAdd(lnn(eta), lnND0(eta)), dA)
  }
  const span = 40 * kT
  const eta = bisect(g, -span, m.Wg + span, 1e-12)
  const ln = lnn(eta)
  const lp = lnp(eta)
  return {
    eta,
    n: Math.exp(ln),
    p: Math.exp(lp),
    lnN: ln,
    lnP: lp,
    NDp: ND > 0 ? Math.exp(lnNDp(eta)) : 0,
    NAm: NA > 0 ? Math.exp(lnNAm(eta)) : 0,
    dWD,
    dWA,
  }
}

/**
 * Beweglichkeit über Dotierung N = N_D + N_A und Temperatur (S. 60–66): Gitter- und
 * Störstellenstreuung addieren sich.
 */
export function mobility(c: Constants, material: Material, carrier: Carrier, N: number, T: number): number {
  if (material === 'SiO2') return 0
  const s = carrier === 'n' ? 'N' : 'P'
  const max = cv(c, `muMax${s}`, material)
  const min = cv(c, `muMin${s}`, material)
  const ref = cv(c, `Nref${s}`, material)
  const a = cv(c, `a${s}`, material)
  const mu300 = min + (max - min) / (1 + (N / ref) ** a)
  const t = T / 300
  // μ_min über μ_max (geänderte Konstanten): die Störstellen streuen dann gar nicht, statt μ negativ zu
  // machen
  const impurity = Math.max(0, 1 / mu300 - 1 / max)
  const inv = (1 / max) * t ** cv(c, 'expLattice') + impurity * t ** -cv(c, 'expImpurity')
  return 1 / inv
}

/** Beweglichkeit bei 300 K, ohne Temperaturgang */
export function mobility300(c: Constants, material: Material, carrier: Carrier, N: number): number {
  return mobility(c, material, carrier, N, 300)
}

/** Driftgeschwindigkeit mit Sättigung (S. 72), b = 2 für Elektronen, 1 für Löcher */
export function driftVelocity(c: Constants, material: Material, carrier: Carrier, mu: number, E: number): number {
  if (material === 'SiO2') return 0
  const vsat = cv(c, 'vsat', material)
  const b = cv(c, carrier === 'n' ? 'bN' : 'bP')
  const v = mu * Math.abs(E)
  return (Math.sign(E) * v) / (1 + (v / vsat) ** b) ** (1 / b)
}

/** Lebensdauer im Gebiet aus τ₀ und der Dotierung (Modellwert, S. 84–92) */
export function lifetime(c: Constants, tau0: number, N: number): number {
  return tau0 / (1 + N / cv(c, 'Ntau'))
}

/** Einstein-Beziehung D = U_T·μ (S. 79) */
export function diffusionConstant(UT: number, mu: number): number {
  return UT * mu
}

/** Diffusionslänge L = √(D·τ) */
export function diffusionLength(D: number, tau: number): number {
  return Math.sqrt(D * tau)
}

/**
 * Diffusionsspannung U_D = U_T·ln(N_A·N_D/n_i²), mit den Majoritäten bei vollständiger Ionisation,
 * damit U_D bei Eigenleitung gegen 0 geht statt negativ zu werden (S. 117). `lnNi`, weil n_i selbst mit
 * geänderten Konstanten unter die kleinste Zahl fallen kann.
 */
export function builtIn(UT: number, NA: number, ND: number, ni: number, lnNi = Math.log(ni)): number {
  const pp = fullIonization(ni, 0, NA).p
  const nn = fullIonization(ni, ND, 0).n
  return UT * (Math.log(pp) + Math.log(nn) - 2 * lnNi)
}

/** Die Formel des Skripts ohne Eigenleitungs-Korrektur, für die Prüfwerte */
export function builtInSimple(UT: number, NA: number, ND: number, ni: number): number {
  return UT * Math.log((NA * ND) / (ni * ni))
}

/**
 * Weite der Raumladungszone (S. 105–122), U_D − U nach unten auf 1 mV begrenzt. `oneSided`:
 * nur die Seite mit N_D (Schottky).
 */
export function depletionWidth(c: Constants, epsr: number, UD: number, U: number, NA: number, ND: number): number {
  const barrier = Math.max(UD - U, 1e-3)
  const inv = (NA > 0 ? 1 / NA : 0) + (ND > 0 ? 1 / ND : 0)
  return Math.sqrt(((2 * cv(c, 'eps0') * epsr) / cv(c, 'q')) * barrier * inv)
}

/**
 * Raumladungszone eines Übergangs zwischen Seite a (Dotierung Na, Platz bis zum Kontakt Wa) und
 * Seite b (Nb, Wb). Reicht eine Seite bis an ihren Kontakt (Durchgriff), endet die RLZ dort; die
 * übrige Spannung trägt ein gleichförmiges Feld (Ea0, Eb0: Betrag des Felds am Kontakt, gehalten von
 * einer Flächenladung dort), und die andere Seite wächst mit, bis die Ladungen wieder gleich sind:
 * Na·wa + ε·Ea0/q = Nb·wb + ε·Eb0/q. U_D − U nach unten auf 1 mV begrenzt. Na = 0: Schottky, nur
 * Seite b. `Emax`: Betrag des Felds am Übergang, das größte.
 */
export type Depletion = { w: number; wa: number; wb: number; Ea0: number; Eb0: number; Emax: number; reach: boolean }

export function depletion(c: Constants, epsr: number, UD: number, U: number, Na: number, Nb: number, Wa = Infinity, Wb = Infinity): Depletion {
  const q = cv(c, 'q')
  const eps = cv(c, 'eps0') * epsr
  const b = Math.max(UD - U, 1e-3)
  const k = (2 * eps) / q
  if (!(Na > 0)) {
    const w0 = Math.sqrt((k * b) / Nb)
    if (w0 <= Wb) return { w: w0, wa: 0, wb: w0, Ea0: 0, Eb0: 0, Emax: (q * Nb * w0) / eps, reach: false }
    const Eb0 = b / Wb - (q * Nb * Wb) / (2 * eps)
    return { w: Wb, wa: 0, wb: Wb, Ea0: 0, Eb0, Emax: Eb0 + (q * Nb * Wb) / eps, reach: true }
  }
  const w0 = Math.sqrt(k * b * (1 / Na + 1 / Nb))
  const wa0 = (w0 * Nb) / (Na + Nb)
  const wb0 = (w0 * Na) / (Na + Nb)
  if (wa0 <= Wa && wb0 <= Wb) return { w: w0, wa: wa0, wb: wb0, Ea0: 0, Eb0: 0, Emax: (q * Nb * wb0) / eps, reach: false }
  // eine Seite am Kontakt: U_D − U = q/ε·(N·w²/2 + N·w·W − N′·W²/2) für die andere Weite w
  if (wb0 > Wb) {
    const wa = -Wb + Math.sqrt(Wb * Wb + (Nb * Wb * Wb + k * b) / Na)
    if (wa <= Wa) {
      const Emax = (q * Na * wa) / eps
      return { w: wa + Wb, wa, wb: Wb, Ea0: 0, Eb0: Emax - (q * Nb * Wb) / eps, Emax, reach: true }
    }
  } else {
    const wb = -Wa + Math.sqrt(Wa * Wa + (Na * Wa * Wa + k * b) / Nb)
    if (wb <= Wb) {
      const Emax = (q * Nb * wb) / eps
      return { w: Wa + wb, wa: Wa, wb, Ea0: Emax - (q * Na * Wa) / eps, Eb0: 0, Emax, reach: true }
    }
  }
  // beide Seiten am Kontakt
  const Emax = (b + (q * (Na * Wa * Wa + Nb * Wb * Wb)) / (2 * eps)) / (Wa + Wb)
  return { w: Wa + Wb, wa: Wa, wb: Wb, Ea0: Emax - (q * Na * Wa) / eps, Eb0: Emax - (q * Nb * Wb) / eps, Emax, reach: true }
}

/** Sperrschichtkapazität je Fläche C_s = ε₀·ε_r/w */
export function junctionCapacitance(c: Constants, epsr: number, w: number): number {
  return (cv(c, 'eps0') * epsr) / w
}

export type Breakdown = {
  /** U_BR bei 300 K und bei T, in V (Betrag) */
  U300: number
  U: number
  /** Temperaturkoeffizient α in 1/K */
  alpha: number
  /** Anteil der Lawine: 0 reiner Zener-Effekt, 1 reine Lawine */
  avalanche: number
}

/** Durchbruch nach Sze (Abschnitt 8, „Durchbruch“) */
export function breakdown(c: Constants, Wg: number, NA: number, ND: number, T: number): Breakdown {
  const Neff = (NA * ND) / (NA + ND)
  const U300 =
    cv(c, 'UBR0') * (Wg / cv(c, 'WgBR')) ** cv(c, 'expBRg') * (Neff / cv(c, 'NBR')) ** -cv(c, 'expBRN')
  const a0 = cv(c, 'alphaBR')
  const alpha = Math.max(-a0, a0 * (1 - cv(c, 'UalphaBR') / U300))
  const U = U300 * (1 + alpha * (T - 300))
  const z = cv(c, 'UZener')
  const l = cv(c, 'UAval')
  const avalanche = U300 <= z ? 0 : U300 >= l ? 1 : (U300 - z) / (l - z)
  return { U300, U, alpha, avalanche }
}

/** Lawinen-Vervielfachung M = 1/(1 − (|U|/U_BR)^4), oben begrenzt */
export function multiplication(c: Constants, U: number, UBR: number, cap = 1e6): number {
  const x = Math.abs(U) / UBR
  if (x <= 0) return 1
  const d = 1 - x ** cv(c, 'expAval')
  return d <= 1 / cap ? cap : 1 / d
}

/**
 * Profil des Überschusses in einem Gebiet beliebiger Länge (S. 95–96, 125, 189): c₁ am Anfang
 * (x = 0), c₂ am Ende (x = w). Für w/L > 20 mit e-Funktionen, sonst liefe sinh über.
 */
export function sinhProfile(c1: number, c2: number, w: number, L: number, x: number): number {
  // Rundung am Rand (x knapp jenseits von w) gäbe sonst ein falsches Vorzeichen
  x = Math.min(Math.max(x, 0), w)
  const r = w / L
  if (r > 20) return c1 * Math.exp(-x / L) + c2 * Math.exp(-(w - x) / L)
  if (r < 1e-6) return c1 + ((c2 - c1) * x) / w
  return (c1 * Math.sinh((w - x) / L) + c2 * Math.sinh(x / L)) / Math.sinh(r)
}

/** −dc/dx am Anfang (x = 0) der sinh-Lösung: Fluss in Richtung +x geteilt durch D */
export function sinhOutflowStart(c1: number, c2: number, w: number, L: number): number {
  const r = w / L
  if (r > 20) return c1 / L
  if (r < 1e-6) return (c1 - c2) / w
  return (c1 / Math.tanh(r) - c2 / Math.sinh(r)) / L
}

/** −dc/dx am Ende (x = w): Fluss in Richtung +x geteilt durch D */
export function sinhOutflowEnd(c1: number, c2: number, w: number, L: number): number {
  const r = w / L
  if (r > 20) return -c2 / L
  if (r < 1e-6) return (c1 - c2) / w
  return (c1 / Math.sinh(r) - c2 / Math.tanh(r)) / L
}

/** L·tanh(w/L): an die Stelle von L tritt bei kurzen Gebieten die Weite (S. 189) */
export function effectiveLength(w: number, L: number): number {
  return w / L > 20 ? L : L * Math.tanh(w / L)
}

/** Debye-Länge √(ε·U_T/(q·N)): schärfer ist der Rand einer RLZ nicht */
export function debyeLength(c: Constants, epsr: number, UT: number, N: number): number {
  return Math.sqrt((cv(c, 'eps0') * epsr * UT) / (cv(c, 'q') * N))
}

/**
 * Weite, über die die Minoritäten durch ein neutrales Gebiet diffundieren: die neutrale Weite w des
 * Gebiets mit der Weite W, aber nie unter zwei Debye-Längen LD, und die RLZ, die sie freigibt, behält
 * mindestens eine (`room`: die Weite ohne diese RLZ). Füllt die RLZ ein dünnes Gebiet fast aus, wüchse
 * der Diffusionsstrom sonst mit 1/w ins Hundertfache und fiele mit steigender Spannung wieder, weil
 * sich das Gebiet schneller öffnet, als e^(U/U_T) steigt.
 */
export function diffusionWidth(w: number, W: number, LD: number, room = W): number {
  return Math.max(Math.min(w, room - LD), Math.min(W, 2 * LD))
}

/**
 * Überschuss am Rand der RLZ bei beliebiger Injektion (S. 139): p·n = n_i²·e^(U/U_T) mit
 * n = N + p′. Geht bei kleiner Spannung in n_i²/N·(e^(U/U_T) − 1) über, bei großer in
 * n_i·e^(U/2U_T).
 */
export function injectedExcess(ni: number, N: number, U: number, UT: number): number {
  const e = Math.exp(Math.min(700, U / UT))
  const s = (x: number) => Math.sqrt((N * N) / 4 + ni * ni * x)
  return (ni * ni * Math.expm1(Math.min(700, U / UT))) / (s(e) + s(1))
}

/** Wellenlänge zu einer Energie in eV, in cm: λ = h·c/(q·W) */
export function wavelength(c: Constants, W: number): number {
  return (cv(c, 'h') * cv(c, 'c')) / (cv(c, 'q') * W)
}
