// Zeichen und Einheit jeder Größe an einer Stelle; Regler, Achsen, Plaketten und die Legende der
// Formeln nehmen ihre Beschriftung von hier. Die Namen in Worten stehen in `src/messages.ts`
// (`quantityNames`, gleicher Schlüssel). Werte werden in den Einheiten der Rechnung gespeichert;
// `units` nennt die Einheiten, in denen sie angezeigt werden können (Faktor: Wert = Anzeige · f).

export type Unit = { label: string; factor: number }

export type Quantity = {
  /** Formelzeichen in TeX und als Text für Beschriftungen in Mono */
  tex: string
  text: string
  /** mögliche Einheiten, aufsteigend; die Anzeige wählt die passende */
  units: readonly Unit[]
  /** Art: Parameter, Konstante oder berechnet */
  kind: 'param' | 'computed'
}

const V: Unit[] = [
  { label: 'µV', factor: 1e-6 },
  { label: 'mV', factor: 1e-3 },
  { label: 'V', factor: 1 },
]
const LEN: Unit[] = [
  { label: 'nm', factor: 1e-7 },
  { label: 'µm', factor: 1e-4 },
  { label: 'mm', factor: 0.1 },
]
const TIME: Unit[] = [
  { label: 'fs', factor: 1e-15 },
  { label: 'ps', factor: 1e-12 },
  { label: 'ns', factor: 1e-9 },
  { label: 'µs', factor: 1e-6 },
  { label: 'ms', factor: 1e-3 },
  { label: 's', factor: 1 },
]
const DENS: Unit[] = [{ label: 'cm⁻³', factor: 1 }]
const JD: Unit[] = [{ label: 'A/cm²', factor: 1 }]
const CUR: Unit[] = [
  { label: 'pA', factor: 1e-12 },
  { label: 'nA', factor: 1e-9 },
  { label: 'µA', factor: 1e-6 },
  { label: 'mA', factor: 1e-3 },
  { label: 'A', factor: 1 },
]
const FIELD: Unit[] = [
  { label: 'V/cm', factor: 1 },
  { label: 'kV/cm', factor: 1e3 },
  { label: 'MV/cm', factor: 1e6 },
]
const CAPA: Unit[] = [
  { label: 'pF/cm²', factor: 1e-12 },
  { label: 'nF/cm²', factor: 1e-9 },
  { label: 'µF/cm²', factor: 1e-6 },
]
const CAP: Unit[] = [
  { label: 'aF', factor: 1e-18 },
  { label: 'fF', factor: 1e-15 },
  { label: 'pF', factor: 1e-12 },
]
const COND: Unit[] = [
  { label: 'mS/cm²', factor: 1e-3 },
  { label: 'S/cm²', factor: 1 },
  { label: 'kS/cm²', factor: 1e3 },
]
const S: Unit[] = [
  { label: 'µS', factor: 1e-6 },
  { label: 'mS', factor: 1e-3 },
  { label: 'S', factor: 1 },
]
const FREQ: Unit[] = [
  { label: 'Hz', factor: 1 },
  { label: 'kHz', factor: 1e3 },
  { label: 'MHz', factor: 1e6 },
  { label: 'GHz', factor: 1e9 },
]
const one = (label: string): Unit[] => [{ label, factor: 1 }]
const none: Unit[] = [{ label: '', factor: 1 }]

const q = (tex: string, text: string, units: Unit[], kind: Quantity['kind'] = 'computed'): Quantity => ({
  tex,
  text,
  units,
  kind,
})

export const QUANTITIES = {
  // Parameter
  T: q('T', 'T', one('K'), 'param'),
  ND: q('N_D', 'N_D', DENS, 'param'),
  NA: q('N_A', 'N_A', DENS, 'param'),
  NE: q('N_E', 'N_E', DENS, 'param'),
  NB: q('N_B', 'N_B', DENS, 'param'),
  NC: q('N_C', 'N_C', DENS, 'param'),
  NK: q('N_K', 'N_K', DENS, 'param'),
  NSub: q('N_A', 'N_A', DENS, 'param'),
  length: q('l', 'l', LEN, 'param'),
  Wp: q('W_p', 'W_p', LEN, 'param'),
  Wn: q('W_n', 'W_n', LEN, 'param'),
  WE: q('W_E', 'W_E', LEN, 'param'),
  WB: q('W_B', 'W_B', LEN, 'param'),
  WC: q('W_C', 'W_C', LEN, 'param'),
  L: q('L', 'L', LEN, 'param'),
  dox: q('d_{ox}', 'd_ox', LEN, 'param'),
  tau0: q('\\tau_0', 'τ₀', TIME, 'param'),
  U: q('U', 'U', V, 'param'),
  UBE: q('U_{BE}', 'U_BE', V, 'param'),
  UCE: q('U_{CE}', 'U_CE', V, 'param'),
  UGS: q('U_{GS}', 'U_GS', V, 'param'),
  UDS: q('U_{DS}', 'U_DS', V, 'param'),
  UBS: q('U_{BS}', 'U_BS', V, 'param'),
  light: q('\\Phi', 'Φ', one('%'), 'param'),
  hnu: q('h\\nu', 'hν', one('eV'), 'param'),
  // berechnet
  UT: q('U_T', 'U_T', V),
  ni: q('n_i', 'n_i', DENS),
  n: q('n', 'n', DENS),
  p: q('p', 'p', DENS),
  n0: q('n_0', 'n₀', DENS),
  p0: q('p_0', 'p₀', DENS),
  mun: q('\\mu_n', 'μ_n', one('cm²/(V·s)')),
  mup: q('\\mu_p', 'μ_p', one('cm²/(V·s)')),
  Dn: q('D_n', 'D_n', one('cm²/s')),
  Dp: q('D_p', 'D_p', one('cm²/s')),
  tau: q('\\tau', 'τ', TIME),
  taun: q('\\tau_n', 'τ_n', TIME),
  taup: q('\\tau_p', 'τ_p', TIME),
  Ln: q('L_n', 'L_n', LEN),
  Lp: q('L_p', 'L_p', LEN),
  Ldiff: q('L', 'L', LEN),
  sigma: q('\\sigma', 'σ', one('S/cm')),
  vD: q('v_D', 'v_D', one('cm/s')),
  vn: q('v_n', 'v_n', one('cm/s')),
  vp: q('v_p', 'v_p', one('cm/s')),
  dnMean: q('\\overline{\\Delta n}', 'Δn̄', DENS),
  NDp: q('N_D^+', 'N_D⁺', DENS),
  NAm: q('N_A^-', 'N_A⁻', DENS),
  E: q('E', 'E', FIELD),
  j: q('j', 'j', JD),
  jE: q('j_E', 'j_E', JD),
  jB: q('j_B', 'j_B', JD),
  jC: q('j_C', 'j_C', JD),
  ID: q('I_D', 'I_D', CUR),
  UD: q('U_D', 'U_D', V),
  barrier: q('U_D - U', 'U_D − U', V),
  w: q('w', 'w', LEN),
  wp: q('w_p', 'w_p', LEN),
  wn: q('w_n', 'w_n', LEN),
  wB: q('w_B', 'w_B', LEN),
  Emax: q('|E|_{max}', '|E|max', FIELD),
  Cs: q("C'_s", 'C′_s', CAPA),
  CD: q("C'_D", 'C′_D', CAPA),
  gd: q("g'_d", 'g′_d', COND),
  rd: q("r'_d", 'r′_d', one('Ω·cm²')),
  js: q('j_s', 'j_s', JD),
  UBR: q('U_{BR}', 'U_BR', V),
  Wg: q('W_g', 'W_g', one('eV')),
  lambda: q('\\lambda', 'λ', LEN),
  B: q('B', 'B', none),
  gamma: q('\\gamma', 'γ', none),
  alphaT: q('\\alpha_T', 'α_T', none),
  AV: q('A_V', 'A_V', none),
  gm: q('g_m', 'g_m', S),
  rBE: q('r_{BE}', 'r_BE', one('Ω·cm²')),
  rCE: q('r_{CE}', 'r_CE', one('Ω·cm²')),
  Uea: q('U_{ea}', 'U_ea', V),
  fT: q('f_T', 'f_T', FREQ),
  fbeta: q('f_\\beta', 'f_β', FREQ),
  Uth: q('U_{th}', 'U_th', V),
  UDSsat: q('U_{DSsat}', 'U_DSsat', V),
  Cox: q("C'_{ox}", 'C′_ox', CAPA),
  CoxTotal: q('C_{ox}', 'C_ox', CAP),
  phib: q('\\varphi_b', 'φ_b', V),
  phib300: q('\\varphi_{b,300}', 'φ_b,300', V),
  gammaBody: q('\\gamma', 'γ', one('√V')),
  K: q('K', 'K', one('A/V²')),
  Eox: q('E_{ox}', 'E_ox', FIELD),
  psis: q('\\psi_s', 'ψ_s', V),
  // im Modell in V/Dekade
  S: q('S', 'S', [{ label: 'mV/dec', factor: 1e-3 }]),
  Tj: q('T_j', 'T_j', one('K')),
  // Hilfsgrößen der Formeln
  NLT: q('N_L', 'N_L', DENS),
  NVT: q('N_V', 'N_V', DENS),
  kT: q('kT', 'kT', one('eV')),
  Nside: q('N', 'N', DENS),
  pn0: q('p_{n0}', 'p_n0', DENS),
  np0: q('n_{p0}', 'n_p0', DENS),
  // Anteile von j neben der Diffusion (Schottky: neben der thermischen Emission, dort auch j_p)
  jRLZ: q('j_{RLZ}', 'j_RLZ', JD),
  jBR: q('j_{BR}', 'j_BR', JD),
  jT: q('j_T', 'j_T', JD),
  jph: q('j_{ph}', 'j_ph', JD),
  jpS: q('j_p', 'j_p', JD),
  pEdge: q("p'_n", 'p′_n', DENS),
  nEdge: q("n'_p", 'n′_p', DENS),
  pp0: q('p_{p0}', 'p_p0', DENS),
  nn0: q('n_{n0}', 'n_n0', DENS),
  LpEff: q("L'_p", 'L′_p', LEN),
  LnEff: q("L'_n", 'L′_n', LEN),
  Uj: q('U', 'U', V),
  Neff: q('N_{eff}', 'N_eff', DENS),
  bBE: q('w_{BE,B}', 'w_BE,B', LEN),
  bBC: q('w_{BC,B}', 'w_BC,B', LEN),
  DE: q('D_p', 'D_p', one('cm²/s')),
  DB: q('D_n', 'D_n', one('cm²/s')),
  LE: q('L_p', 'L_p', LEN),
  LB: q('L_n', 'L_n', LEN),
  tauBase: q('\\tau_n', 'τ_n', TIME),
  jnE: q('j_{nE}', 'j_nE', JD),
  jnC: q('j_{nC}', 'j_nC', JD),
  beta: q('\\beta_0', 'β₀', none),
  Ut0: q('U_{t0}', 'U_t0', V),
  sigmaD: q('\\sigma', 'σ', none),
  a: q('U_{GS}-U_{th}', 'U_GS − U_th', V),
  // vertauschte Anschlüsse: vom Drain aus, das jetzt die Source ist (nFET U_GD − U_th(U_BD, U_SD))
  aRev: q('a', 'a', V),
  lambdaM: q('\\lambda', 'λ', one('1/V')),
  muCh: q('\\mu_n', 'μ_n', one('cm²/(V·s)')),
  // Gegenstücke für pnp und pFET (Löcher statt Elektronen, n-Substrat): siehe MIRROR
  jpE: q('j_{pE}', 'j_pE', JD),
  jpC: q('j_{pC}', 'j_pC', JD),
  DEn: q('D_n', 'D_n', one('cm²/s')),
  DBp: q('D_p', 'D_p', one('cm²/s')),
  LEn: q('L_n', 'L_n', LEN),
  LBp: q('L_p', 'L_p', LEN),
  tauBaseP: q('\\tau_p', 'τ_p', TIME),
  muChHole: q('\\mu_p', 'μ_p', one('cm²/(V·s)')),
  NSubD: q('N_D', 'N_D', DENS, 'param'),
  aP: q('U_{th}-U_{GS}', 'U_th − U_GS', V),
  W: q('W', 'W', LEN),
  Uox: q('U_{ox}', 'U_ox', V),
  m: q('m', 'm', none),
  Da: q('D', 'D', one('cm²/s')),
  tauMain: q('\\tau', 'τ', TIME),
  jG: q('j_G', 'j_G', JD),
  Ich: q('I_K', 'I_K', CUR),
  IBD: q('I_{BD}', 'I_BD', CUR),
} as const satisfies Record<string, Quantity>

export type QuantityKey = keyof typeof QUANTITIES

/**
 * Größen, deren Zeichen am Träger hängt, und ihr Gegenstück. Transistor und MOSFET rechnen wie npn
 * und nFET; beim pnp und pFET zeigen Formeln, Legenden und Regler das Gegenstück (D_p statt D_n,
 * j_pE statt j_nE, N_D für das n-Substrat). Die Werte bleiben unter dem ursprünglichen Schlüssel.
 */
const PAIRS: [QuantityKey, QuantityKey][] = [
  ['NA', 'ND'],
  ['mun', 'mup'],
  ['Dn', 'Dp'],
  ['taun', 'taup'],
  ['Ln', 'Lp'],
  ['jnE', 'jpE'],
  ['jnC', 'jpC'],
  ['DE', 'DEn'],
  ['DB', 'DBp'],
  ['LE', 'LEn'],
  ['LB', 'LBp'],
  ['tauBase', 'tauBaseP'],
  ['muCh', 'muChHole'],
  ['NSub', 'NSubD'],
  ['a', 'aP'],
]
export const MIRROR: Partial<Record<string, QuantityKey>> = Object.fromEntries(PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]))

/** Die Größe, wie sie gezeigt wird: beim pnp und pFET ihr Gegenstück */
export function shownQuantity<K extends string>(key: K, mirrored: boolean): K | QuantityKey {
  return mirrored ? (MIRROR[key] ?? key) : key
}

/** Die passende Einheit für einen Wert: die größte, in der er mindestens 1 ist */
export function pickUnit(units: readonly Unit[], v: number): Unit {
  const a = Math.abs(v)
  if (a === 0 || !Number.isFinite(a)) return units.find((u) => u.factor === 1) ?? units[0]
  let best = units[0]
  for (const u of units) if (a >= u.factor * 0.9995) best = u
  return best
}
