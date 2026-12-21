// Was alle vier Modelle teilen: Profile über x für Bauelement und Linse, Gebiete für die Abbildung
// aufs Bild, die Reglerabbildungen der Spannungen.
import type { Constants } from '@/lib/constants'

/** Profile über x, alle Felder gleich lang; x in cm vom linken Kontakt, Energien in eV */
export type Profiles = {
  x: Float64Array
  n: Float64Array
  p: Float64Array
  WL: Float64Array
  WV: Float64Array
  WFn: Float64Array
  WFp: Float64Array
  /** Feld in V/cm, Potential in V, Raumladung in A·s/cm³ */
  E: Float64Array
  phi: Float64Array
  rho: Float64Array
  /**
   * Raumladung der Übergänge, je Abschnitt der RLZ einer: ϱ gleichförmig, E gerade von E0 nach E1.
   * Die Seite mit der höheren Dotierung ist oft tausendmal schmaler als die andere und fiele auf
   * dem Raster des Bilds zwischen zwei Punkte.
   */
  blocks?: ChargeBlock[]
}

export type ChargeBlock = { x0: number; x1: number; rho: number; E0: number; E1: number }

/** Ein Gebiet über x; `kind` sagt, wie es gezeichnet wird */
export type Zone = {
  from: number
  to: number
  kind: 'p' | 'n' | 'rlz' | 'metal' | 'i'
  /** Feste Breite des Gebiets im Bild, als Anteil (die Summe aller ist 1) */
  share: number
}

/** Ergebnis jeder Erkennung: genau ein Fall und bis zu einigen Hinweisen, als Schlüssel */
export type Detected = { case: string; hints: string[] }

export type Model<P, S> = {
  initial: P
  evaluate: (p: P, c: Constants, opts?: { profiles?: boolean }) => S
  detect: (s: S, c: Constants) => Detected
}

/** Profile mit n Punkten anlegen */
export function emptyProfiles(n: number): Profiles {
  const f = () => new Float64Array(n)
  return { x: f(), n: f(), p: f(), WL: f(), WV: f(), WFn: f(), WFp: f(), E: f(), phi: f(), rho: f() }
}

// --- Spannungsregler: s von −1 bis 1, 0 V genau in der Mitte (Abschnitt 4, „Bereiche“) ---------

export type VoltageMap = { toU: (s: number) => number; toS: (U: number) => number; min: number; max: number }

/** Zwei Äste: oben a·s^ka, unten −b·|s|^kb */
export function voltageMap(a: number, ka: number, b: number, kb: number): VoltageMap {
  return {
    toU: (s) => (s >= 0 ? a * s ** ka : -b * (-s) ** kb),
    toS: (U) => (U >= 0 ? Math.min(1, (U / a) ** (1 / ka)) : -Math.min(1, (-U / b) ** (1 / kb))),
    min: -b,
    max: a,
  }
}

/** U_max des pn-Übergangs: 1 V bis W_g = 1,2 eV, darüber 1,05·W_g/q */
export function junctionUmax(Wg: number): number {
  return Wg <= 1.2 ? 1 : 1.05 * Wg
}

export const CRYSTAL_U = voltageMap(20, 2, 20, 2)
export const junctionU = (Wg: number) => voltageMap(junctionUmax(Wg), 1, 16, 2)
export const BIPOLAR_UBE = voltageMap(0.9, 1, 5, 2)
export const BIPOLAR_UCE = voltageMap(10, 2, 2, 2)
export const MOS_UGS = voltageMap(3, 1, 3, 1)
export const MOS_UDS = voltageMap(5, 2, 1, 2)
export const MOS_UBS = voltageMap(0.5, 1, 3, 2)
