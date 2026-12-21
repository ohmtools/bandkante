// Register aller Konstanten: jeder Zahlenwert aus den Gleichungen der vier Modelle, der nicht selbst
// berechnet wird und keine mathematische Zahl ist (Abschnitt 7 der Umsetzungsanweisung). Jeder
// Eintrag hat einen Standardwert, eine Einheit, feste Grenzen (dahinter weist die Eingabe ab), einen
// Vertrauensbereich (dahinter warnt die App) und eine Quelle. Werte stehen in den Einheiten der
// Rechnung (cm, s, V, A, eV, K, cm⁻³); `scale` rechnet in die angezeigte Einheit um
// (angezeigt = Wert / scale). Die Namen stehen in `src/messages.ts` (`constNames`), dort nach `base`.

export const MATERIALS = ['Si', 'Ge', 'GaAs', 'GaN', 'AlN', 'SiO2'] as const
export type Material = (typeof MATERIALS)[number]
/** Dotierbare Materialien (alle außer SiO₂) */
export const DOPABLE: readonly Material[] = ['Si', 'Ge', 'GaAs', 'GaN', 'AlN']
/** Materialien des pn-Übergangs */
export const JUNCTION_MATERIALS: readonly Material[] = ['Si', 'Ge', 'GaAs', 'GaN']

export const GROUPS = [
  'natural',
  'material',
  'transport',
  'breakdown',
  'crystal',
  'junction',
  'bipolar',
  'mosfet',
  'limits',
  'detection',
] as const
export type Group = (typeof GROUPS)[number]

/**
 * Wie der Vertrauensbereich entsteht (Tabelle „Warnung bei unzuverlässigen Ergebnissen“):
 * natural ½…2, gap 0,5…8 eV, eps 2…50, nlnv 10¹⁷…10²¹, match 0,2…5, level 0,001…0,3 eV,
 * transport 0,1…10, exponent ±50 %, threshold ½…2 (und die Reihenfolge der Fälle), model 0,1…10,
 * voltage ±0,5 V.
 */
export type Kind =
  | 'natural'
  | 'gap'
  | 'eps'
  | 'nlnv'
  | 'match'
  | 'level'
  | 'transport'
  | 'exponent'
  | 'threshold'
  | 'model'
  | 'voltage'

/** Quelle: Seite im Skript ("S. 81"), Literaturwert oder Modellwert */
export type Source = string | 'lit' | 'model'

export type ConstDef = {
  key: string
  base: string
  material?: Material
  group: Group
  kind: Kind
  /** Formelzeichen in TeX */
  tex: string
  /** Angezeigte Einheit, als Text */
  unit: string
  /** angezeigt = Wert / scale */
  scale: number
  value: number
  min: number
  max: number
  trust: [number, number]
  source: Source
}

type Spec = {
  base: string
  group: Group
  kind: Kind
  tex: string
  unit: string
  scale?: number
  source: Source
  /** Feste Grenzen; ohne Angabe nach der Art */
  limits?: [number, number]
}

function trustOf(kind: Kind, v: number): [number, number] {
  const factor = (lo: number, hi: number): [number, number] =>
    v >= 0 ? [v * lo, v * hi] : [v * hi, v * lo]
  let t: [number, number]
  switch (kind) {
    case 'natural':
    case 'threshold':
      return factor(0.5, 2)
    case 'gap':
      t = [0.5, 8]
      break
    case 'eps':
      t = [2, 50]
      break
    case 'nlnv':
      t = [1e17, 1e21]
      break
    case 'match':
      t = [0.2, 5]
      break
    case 'level':
      t = [0.001, 0.3]
      break
    case 'transport':
    case 'model':
      return factor(0.1, 10)
    case 'exponent':
      return factor(0.5, 1.5)
    case 'voltage':
      return [v - 0.5, v + 0.5]
  }
  // Liegt der Standardwert selbst außerhalb (der Akzeptor in AlN), gilt ½…2 um ihn.
  return v < t[0] || v > t[1] ? factor(0.5, 2) : t
}

function limitsOf(kind: Kind, v: number): [number, number] {
  switch (kind) {
    case 'gap':
      return [0.01, 15]
    case 'eps':
      return [1, 200]
    case 'nlnv':
      return [1e14, 1e24]
    case 'match':
      return [0.01, 100]
    case 'level':
      return [1e-5, 2]
    case 'exponent':
      return v >= 0 ? [0, v * 10] : [v * 10, 0]
    case 'voltage':
      return [v - 10, v + 10]
    default:
      return v >= 0 ? [v / 1000, v * 1000] : [v * 1000, v / 1000]
  }
}

const defs: ConstDef[] = []

function add(spec: Spec, value: number, material?: Material) {
  const key = material ? `${spec.base}_${material}` : spec.base
  // Gerundet: 2·10⁻⁸ / 1000 ist 2,0000000000000002·10⁻¹¹, die angezeigte Grenze selbst fiele sonst durch
  const [min, max] = (spec.limits ?? limitsOf(spec.kind, value)).map((x) => Number(x.toPrecision(12)))
  defs.push({
    key,
    base: spec.base,
    material,
    group: spec.group,
    kind: spec.kind,
    tex: spec.tex,
    unit: spec.unit,
    scale: spec.scale ?? 1,
    value,
    min,
    max,
    trust: trustOf(spec.kind, value),
    source: spec.source,
  })
}

function one(spec: Spec, value: number) {
  add(spec, value)
}

function perMaterial(spec: Spec, values: Partial<Record<Material, number>>) {
  for (const mat of MATERIALS) {
    const v = values[mat]
    if (v !== undefined) add(spec, v, mat)
  }
}

// --- Naturkonstanten (S. 7–8, 81) -------------------------------------------------------------
one({ base: 'q', group: 'natural', kind: 'natural', tex: 'q', unit: 'A·s', source: 'S. 7' }, 1.60206e-19)
one({ base: 'k', group: 'natural', kind: 'natural', tex: 'k', unit: 'J/K', source: 'S. 7' }, 1.38044e-23)
one({ base: 'h', group: 'natural', kind: 'natural', tex: 'h', unit: 'W·s²', source: 'S. 7' }, 6.62517e-34)
one({ base: 'c', group: 'natural', kind: 'natural', tex: 'c', unit: 'cm/s', source: 'S. 8' }, 2.99793e10)
one(
  { base: 'eps0', group: 'natural', kind: 'natural', tex: '\\varepsilon_0', unit: 'A·s/(V·cm)', source: 'S. 81' },
  8.8543e-14,
)

// --- Material bei 300 K -----------------------------------------------------------------------
perMaterial(
  { base: 'Wg', group: 'material', kind: 'gap', tex: 'W_g', unit: 'eV', source: 'S. 28' },
  { Si: 1.12, Ge: 0.67, GaAs: 1.43, GaN: 3.44, AlN: 6.2, SiO2: 8.0 },
)
perMaterial(
  { base: 'epsr', group: 'material', kind: 'eps', tex: '\\varepsilon_r', unit: '', source: 'S. 81' },
  { Si: 11.9, Ge: 16, GaAs: 12.9, GaN: 8.9, SiO2: 3.9 },
)
perMaterial(
  { base: 'NL', group: 'material', kind: 'nlnv', tex: 'N_L', unit: 'cm⁻³', source: 'lit' },
  { Si: 2.8e19, Ge: 1.04e19, GaAs: 4.7e17, GaN: 2.3e18, AlN: 6.3e18 },
)
perMaterial(
  { base: 'NV', group: 'material', kind: 'nlnv', tex: 'N_V', unit: 'cm⁻³', source: 'lit' },
  { Si: 1.04e19, Ge: 6.0e18, GaAs: 9.0e18, GaN: 4.6e19, AlN: 4.8e20 },
)
perMaterial(
  { base: 'match', group: 'material', kind: 'match', tex: 'f_{N}', unit: '', source: 'model' },
  { Si: 2.2507, Ge: 1.3444, GaAs: 0.9006, GaN: 1, AlN: 1 },
)
perMaterial(
  { base: 'dWD', group: 'material', kind: 'level', tex: 'W_L - W_D', unit: 'eV', source: 'S. 47' },
  { Si: 0.044, Ge: 0.012, GaAs: 0.006, GaN: 0.02, AlN: 0.28 },
)
perMaterial(
  { base: 'dWA', group: 'material', kind: 'level', tex: 'W_A - W_V', unit: 'eV', source: 'S. 47' },
  { Si: 0.045, Ge: 0.01, GaAs: 0.028, GaN: 0.17, AlN: 0.63 },
)
perMaterial(
  { base: 'vsat', group: 'material', kind: 'transport', tex: 'v_{sat}', unit: 'cm/s', source: 'lit' },
  { Si: 1e7, Ge: 6e6, GaAs: 1e7, GaN: 2.5e7, AlN: 1.4e7 },
)
perMaterial(
  { base: 'muMaxN', group: 'material', kind: 'transport', tex: '\\mu_{max,n}', unit: 'cm²/(V·s)', source: 'S. 55' },
  { Si: 1400, Ge: 3900, GaAs: 7800, GaN: 1000, AlN: 300 },
)
perMaterial(
  { base: 'muMinN', group: 'material', kind: 'transport', tex: '\\mu_{min,n}', unit: 'cm²/(V·s)', source: 'S. 65' },
  { Si: 40, Ge: 130, GaAs: 140, GaN: 100, AlN: 30 },
)
perMaterial(
  { base: 'NrefN', group: 'material', kind: 'transport', tex: 'N_{ref,n}', unit: 'cm⁻³', source: 'S. 65' },
  { Si: 1.1e17, Ge: 1.1e17, GaAs: 2.0e17, GaN: 1.1e17, AlN: 1.1e17 },
)
perMaterial(
  { base: 'aN', group: 'material', kind: 'exponent', tex: 'a_n', unit: '', source: 'S. 65' },
  { Si: 0.6, Ge: 0.6, GaAs: 0.34, GaN: 0.6, AlN: 0.6 },
)
perMaterial(
  { base: 'muMaxP', group: 'material', kind: 'transport', tex: '\\mu_{max,p}', unit: 'cm²/(V·s)', source: 'S. 129' },
  { Si: 480, Ge: 1900, GaAs: 380, GaN: 200, AlN: 14 },
)
perMaterial(
  { base: 'muMinP', group: 'material', kind: 'transport', tex: '\\mu_{min,p}', unit: 'cm²/(V·s)', source: 'S. 65' },
  { Si: 55, Ge: 65, GaAs: 50, GaN: 10, AlN: 2 },
)
perMaterial(
  { base: 'NrefP', group: 'material', kind: 'transport', tex: 'N_{ref,p}', unit: 'cm⁻³', source: 'S. 65' },
  { Si: 4.0e17, Ge: 1.1e17, GaAs: 3.3e17, GaN: 1.1e17, AlN: 1.1e17 },
)
perMaterial(
  { base: 'aP', group: 'material', kind: 'exponent', tex: 'a_p', unit: '', source: 'S. 65' },
  { Si: 0.67, Ge: 0.6, GaAs: 0.51, GaN: 0.6, AlN: 0.6 },
)
perMaterial(
  { base: 'Astar', group: 'material', kind: 'model', tex: 'A^{**}', unit: 'A/(cm²·K²)', source: 'model' },
  { Si: 110, Ge: 110, GaAs: 110, GaN: 110 },
)
perMaterial(
  { base: 'PhiB', group: 'material', kind: 'voltage', tex: '\\Phi_B', unit: 'V', source: 'model' },
  { Si: 0.7, Ge: 0.5, GaAs: 0.8, GaN: 1.0 },
)

// --- Transport und Lebensdauer ----------------------------------------------------------------
one({ base: 'expLattice', group: 'transport', kind: 'exponent', tex: '\\alpha_L', unit: '', source: 'S. 64' }, 2.4)
one({ base: 'expImpurity', group: 'transport', kind: 'exponent', tex: '\\alpha_I', unit: '', source: 'S. 66' }, 1.5)
// b in der Sättigung der Driftgeschwindigkeit (1/b) und x_M im Lawinenfaktor ((U/U_BR)^0 = 1, M stets
// am Anschlag) brauchen einen Exponenten über 0: Grenzen ein Zehntel bis das Zehnfache
one({ base: 'bN', group: 'transport', kind: 'exponent', tex: 'b_n', unit: '', source: 'S. 72', limits: [0.2, 20] }, 2)
one({ base: 'bP', group: 'transport', kind: 'exponent', tex: 'b_p', unit: '', source: 'S. 72', limits: [0.1, 10] }, 1)
one({ base: 'Ntau', group: 'transport', kind: 'model', tex: 'N_\\tau', unit: 'cm⁻³', source: 'model' }, 5e17)

// --- Durchbruch -------------------------------------------------------------------------------
one({ base: 'UBR0', group: 'breakdown', kind: 'model', tex: 'U_{BR,0}', unit: 'V', source: 'lit' }, 60)
one({ base: 'WgBR', group: 'breakdown', kind: 'model', tex: 'W_{g,0}', unit: 'eV', source: 'lit' }, 1.1)
one({ base: 'expBRg', group: 'breakdown', kind: 'exponent', tex: 'x_g', unit: '', source: 'lit' }, 1.5)
one({ base: 'NBR', group: 'breakdown', kind: 'model', tex: 'N_{BR}', unit: 'cm⁻³', source: 'lit' }, 1e16)
one({ base: 'expBRN', group: 'breakdown', kind: 'exponent', tex: 'x_N', unit: '', source: 'lit' }, 0.75)
one({ base: 'UZener', group: 'breakdown', kind: 'model', tex: 'U_Z', unit: 'V', source: 'S. 143' }, 5)
one({ base: 'UAval', group: 'breakdown', kind: 'model', tex: 'U_L', unit: 'V', source: 'S. 146' }, 6)
one({ base: 'alphaBR', group: 'breakdown', kind: 'model', tex: '\\alpha_0', unit: '1/K', source: 'model' }, 1e-3)
one({ base: 'UalphaBR', group: 'breakdown', kind: 'model', tex: 'U_\\alpha', unit: 'V', source: 'model' }, 5.5)
one({ base: 'expAval', group: 'breakdown', kind: 'exponent', tex: 'x_M', unit: '', source: 'model', limits: [0.4, 40] }, 4)
one(
  { base: 'jZener', group: 'breakdown', kind: 'model', tex: 'j_Z', unit: 'A/cm²', source: 'model' },
  1e-3,
)
one(
  { base: 'UsZener', group: 'breakdown', kind: 'model', tex: 'U_s', unit: 'mV', scale: 1e-3, source: 'model' },
  0.06,
)

// --- Halbleiter (Simulation 1) ----------------------------------------------------------------
one({ base: 'gD', group: 'crystal', kind: 'model', tex: 'g_D', unit: '', source: 'S. 50' }, 2)
one({ base: 'gA', group: 'crystal', kind: 'model', tex: 'g_A', unit: '', source: 'S. 50' }, 4)
one({ base: 'Nion', group: 'crystal', kind: 'model', tex: 'N_{ion}', unit: 'cm⁻³', source: 'model' }, 3.7e18)
one({ base: 'gmaxCrystal', group: 'crystal', kind: 'model', tex: 'g_{max}', unit: 'cm⁻³s⁻¹', source: 'model' }, 1e22)
one({ base: 'coneCrystal', group: 'crystal', kind: 'model', tex: 'b_{Licht}', unit: '%', scale: 0.01, source: 'model' }, 0.2)

// --- pn-Übergang (Simulation 2) ---------------------------------------------------------------
one({ base: 'Rth', group: 'junction', kind: 'model', tex: 'R_{th}', unit: 'K·cm²/W', source: 'model' }, 10)
one({ base: 'dTmax', group: 'junction', kind: 'model', tex: '\\Delta T_{max}', unit: 'K', source: 'model' }, 150)
one({ base: 'jP0', group: 'junction', kind: 'model', tex: 'j_{P,0}', unit: 'A/cm²', source: 'model' }, 5)
one({ base: 'kTunnel', group: 'junction', kind: 'model', tex: 'k_T', unit: '', source: 'model' }, 18)
one({ base: 'NTunnel', group: 'junction', kind: 'model', tex: 'N_T', unit: 'cm⁻³', source: 'model' }, 5e18)
one({ base: 'UP', group: 'junction', kind: 'model', tex: 'U_P', unit: 'V', source: 'S. 174' }, 0.1)
one({ base: 'gmaxJunction', group: 'junction', kind: 'model', tex: 'g_{max}', unit: 'cm⁻³s⁻¹', source: 'model' }, 2e19)
one({ base: 'coneJunction', group: 'junction', kind: 'model', tex: 'b_{Licht}', unit: '%', scale: 0.01, source: 'model' }, 0.2)
one({ base: 'RV', group: 'junction', kind: 'model', tex: 'R_V', unit: 'Ω·cm²', source: 'model' }, 10)

// --- Bipolartransistor (Simulation 3) ---------------------------------------------------------
one(
  { base: 'dWgBGN', group: 'bipolar', kind: 'model', tex: '\\Delta W_{g,0}', unit: 'meV', scale: 1e-3, source: 'model' },
  0.0187,
)
one({ base: 'NBGN', group: 'bipolar', kind: 'model', tex: 'N_{BGN}', unit: 'cm⁻³', source: 'model' }, 7e17)

// --- MOSFET (Simulation 4) --------------------------------------------------------------------
one({ base: 'PhiMH', group: 'mosfet', kind: 'voltage', tex: '\\Phi_{MH}', unit: 'V', source: 'model' }, -0.18)
one({ base: 'dK', group: 'mosfet', kind: 'model', tex: 'd_K', unit: 'nm', scale: 1e-7, source: 'model' }, 50e-7)
one({ base: 'sigma0', group: 'mosfet', kind: 'model', tex: '\\sigma_0', unit: '', source: 'model' }, 0.1)
one({ base: 'Lsigma', group: 'mosfet', kind: 'model', tex: 'L_\\sigma', unit: 'µm', scale: 1e-4, source: 'model' }, 0.1e-4)
one({ base: 'cT', group: 'mosfet', kind: 'model', tex: 'c_T', unit: 'mV/K', scale: 1e-3, source: 'S. 283' }, -2e-3)
one({ base: 'mIf', group: 'mosfet', kind: 'model', tex: '\\Delta m', unit: '', source: 'model' }, 0.27)
one({ base: 'muChN', group: 'mosfet', kind: 'transport', tex: '\\mu_{K,n}', unit: 'cm²/(V·s)', source: 'S. 280' }, 200)
one({ base: 'muChP', group: 'mosfet', kind: 'transport', tex: '\\mu_{K,p}', unit: 'cm²/(V·s)', source: 'model' }, 70)
one({ base: 'expCh', group: 'mosfet', kind: 'exponent', tex: '\\alpha_K', unit: '', source: 'model' }, 1.5)
one({ base: 'lambdaL', group: 'mosfet', kind: 'model', tex: '\\lambda L', unit: 'µm/V', scale: 1e-4, source: 'model' }, 0.05e-4)
one({ base: 'Cov', group: 'mosfet', kind: 'model', tex: "C'_{ov}", unit: 'fF/µm', scale: 1e-15, source: 'model' }, 0.3e-15)
one({ base: 'jG0', group: 'mosfet', kind: 'model', tex: 'j_{G,0}', unit: 'nA/µm²', scale: 1e-9 * 1e8, source: 'model' }, 1e-9 * 1e8)
one({ base: 'UG0', group: 'mosfet', kind: 'model', tex: 'U_{ox,0}', unit: 'V', source: 'model' }, 1)
one({ base: 'dox0', group: 'mosfet', kind: 'model', tex: 'd_{ox,0}', unit: 'nm', scale: 1e-7, source: 'S. 282' }, 2.6e-7)
one({ base: 'ddox', group: 'mosfet', kind: 'model', tex: '\\Delta d_{ox}', unit: 'nm', scale: 1e-7, source: 'model' }, 0.2e-7)
one({ base: 'AD', group: 'mosfet', kind: 'model', tex: 'A_D', unit: 'µm²', scale: 1e-8, source: 'model' }, 1e-8)
one({ base: 'tauB', group: 'mosfet', kind: 'model', tex: '\\tau_B', unit: 'µs', scale: 1e-6, source: 'model' }, 1e-6)
one({ base: 'RB', group: 'mosfet', kind: 'model', tex: 'R_B', unit: 'kΩ·µm', scale: 1e3, source: 'model' }, 1e3)
one({ base: 'Nwell', group: 'mosfet', kind: 'model', tex: 'N_{D,W}', unit: 'cm⁻³', source: 'model' }, 1e20)
one({ base: 'Umin', group: 'mosfet', kind: 'model', tex: 'U_{min}', unit: 'V', source: 'model' }, 0.1)

// --- Grenzen der Regler (src/lib/limits.ts) -----------------------------------------------------
// Dauerhaft verträgt kein Bauelement mehr Strom; das Feld, bei dem SiO₂ durchbricht
one({ base: 'jMax', group: 'limits', kind: 'model', tex: 'j_{max}', unit: 'A/cm²', source: 'model' }, 1e4)
one({ base: 'EoxBD', group: 'limits', kind: 'model', tex: 'E_{ox,BD}', unit: 'MV/cm', scale: 1e6, source: 'lit' }, 10e6)
// Drainstrom je µm Weite: darüber rechnete Level 1 ohne Geschwindigkeitssättigung bei kurzem Kanal
// mit zig mA/µm
one({ base: 'IDmax', group: 'limits', kind: 'model', tex: "I'_{D,max}", unit: 'mA/µm', scale: 1e-3, source: 'model' }, 2e-3)

// --- Effekt-Erkennung -------------------------------------------------------------------------
const th = (base: string, tex: string, value: number, unit = '', scale = 1) =>
  one({ base, group: 'detection', kind: 'threshold', tex, unit, scale, source: 'model' }, value)
// Halbleiter
th('thCompRel', 'k_{komp}', 0.1)
th('thCompNi', 'k_{komp,i}', 10)
th('thIntrinsic', 'k_{i}', 0.5)
th('thFreeze', 'k_{ion}', 0.85)
th('thSat', 'k_{sat}', 0.5)
th('thInjection', 'k_{inj}', 0.1)
th('thShort', 'k_{kurz}', 0.3)
th('thLong', 'k_{lang}', 3)
th('thFermiEdge', 'T_F', 120, 'K')
th('thMinor', 'k_{min}', 0.1)
// pn-Übergang
th('thVanish', 'k_{0}', 0.5)
th('thEq', 'U_{GG}', 0.08, 'V')
th('thTunnelN', 'N_{T,min}', 2e18, 'cm⁻³')
th('thStrong', 'k_{stark}', 0.1)
th('thAsym', 'k_{asym}', 10)
th('thTempDev', '\\Delta T_{300}', 25, 'K')
// Bipolartransistor
th('thEqBip', 'U_{GG,B}', 0.02, 'V')
th('thShortBase', 'k_{B,kurz}', 0.3)
th('thGamma', '\\gamma_{min}', 0.9)
th('thBLow', 'k_{B}', 0.1)
th('thLongBase', 'k_{B,lang}', 1)
th('thBaseLoss', 'k_{rek}', 0.05)
// MOSFET
th('thSubDiode', 'U_{BD}', 0.6, 'V')
th('thPinchLo', 'k_{ab,1}', 0.95)
th('thPinchHi', 'k_{ab,2}', 1.05)
th('thEox', 'E_{ox,max}', 5e6, 'MV/cm', 1e6)
th('thDibl', '\\sigma U_{DS}', 0.02, 'mV', 1e-3)
th('thTempCross', 'k_T', 2.5e-4, '1/K')
th('thSubLo', 'N_{A,schwach}', 3e16, 'cm⁻³')
th('thSubHi', 'N_{A,stark}', 3e17, 'cm⁻³')
th('thCutDrain', 'k_{QF}', 0.7)
th('thQuasiU', 'U_{QF}', 0.1, 'V')

export const DEFS: readonly ConstDef[] = defs
export const DEF: Readonly<Record<string, ConstDef>> = Object.fromEntries(defs.map((d) => [d.key, d]))

/** Alle Konstanten mit ihren Werten, nach Schlüssel */
export type Constants = Readonly<Record<string, number>>

export const DEFAULTS: Constants = Object.freeze(Object.fromEntries(defs.map((d) => [d.key, d.value])))

/** Der Wert einer Konstanten; materialabhängige mit `mat`. Fehlt sie, ist das ein Programmfehler. */
export function cv(c: Constants, base: string, mat?: Material): number {
  const key = mat ? `${base}_${mat}` : base
  const v = c[key]
  if (v === undefined) throw new Error(`Konstante ${key} fehlt im Register`)
  return v
}

/** Ob ein Wert innerhalb der festen Grenzen liegt */
export function withinLimits(key: string, v: number): boolean {
  const d = DEF[key]
  return d !== undefined && Number.isFinite(v) && v >= d.min && v <= d.max
}

/**
 * Ob ein Wert im Vertrauensbereich liegt. Die Warnung nennt ihn mit sechs Stellen: eine so abgetippte
 * Grenze gehört noch dazu (h ab 3,312585·10⁻³⁴, gezeigt als 3,31258·10⁻³⁴).
 */
export function trusted(key: string, v: number): boolean {
  const d = DEF[key]
  if (!d) return false
  const [lo, hi] = d.trust
  return v >= lo - 1e-5 * Math.abs(lo) && v <= hi + 1e-5 * Math.abs(hi)
}

/** Paare von Schwellen, deren Reihenfolge die Fälle erreichbar hält (kleiner, größer) */
export const ORDERED: readonly [string, string][] = [
  ['thShort', 'thLong'],
  ['thPinchLo', 'thPinchHi'],
  ['UZener', 'UAval'],
  ['thShortBase', 'thLongBase'],
  ['thSubLo', 'thSubHi'],
]

/** Kleinste und größte Beweglichkeit je Material: vertauscht streuten die Störstellen gar nicht mehr */
export const MOBILITY_ORDER: readonly [string, string][] = MATERIALS.filter((mat) => DEF[`muMinN_${mat}`]).flatMap((mat): [string, string][] => [
  [`muMinN_${mat}`, `muMaxN_${mat}`],
  [`muMinP_${mat}`, `muMaxP_${mat}`],
])

/** Die Abweichungen vom Standard */
export function changed(c: Constants): string[] {
  return defs.filter((d) => c[d.key] !== d.value).map((d) => d.key)
}

/** Konstanten mit geänderten Werten; ungültige oder unbekannte Einträge fallen weg */
export function withChanges(changes: Readonly<Record<string, number>>): Constants {
  const out: Record<string, number> = { ...DEFAULTS }
  for (const [k, v] of Object.entries(changes)) if (withinLimits(k, v)) out[k] = v
  return Object.freeze(out)
}

/** Nur die gültigen Abweichungen: bekannter Schlüssel, Zahl in den festen Grenzen, nicht der Standard */
export function validChanges(changes: Readonly<Record<string, unknown>>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(changes)) {
    if (Object.hasOwn(DEF, k) && typeof v === 'number' && withinLimits(k, v) && v !== DEF[k].value) out[k] = v
  }
  return out
}

/** Ob zwei Sätze von Abweichungen dieselben Konstanten ergeben */
export function sameChanges(a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>): boolean {
  const x = validChanges(a)
  const y = validChanges(b)
  const keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every((k) => x[k] === y[k])
}

/** Einzelne Warnungen: geänderte Werte außerhalb ihres Vertrauensbereichs und verletzte Reihenfolgen */
export function valueWarnings(c: Constants): string[] {
  const out: string[] = []
  for (const d of defs) {
    const v = c[d.key]
    if (v !== d.value && !trusted(d.key, v)) out.push(d.key)
  }
  for (const [a, b] of [...ORDERED, ...MOBILITY_ORDER]) {
    if (c[a] >= c[b]) {
      if (c[a] !== DEFAULTS[a] && !out.includes(a)) out.push(a)
      if (c[b] !== DEFAULTS[b] && !out.includes(b)) out.push(b)
    }
  }
  return out
}
