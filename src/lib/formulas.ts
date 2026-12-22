// Formel zum Wert (Abschnitt 7): je berechnetem Wert die Formel aus der Umsetzungsanweisung (KaTeX),
// eine Vorlage, in die die aktuellen Zahlen eingesetzt werden, die Seite im Skript und die Größen
// der Legende. Werte kommen aus `values` der jeweiligen Simulation (Schlüssel wie in
// `src/lib/quantities.ts` oder Konstanten aus dem Register).
import type { MosfetState } from '@/lib/sims/mosfet'

export type FormulaVar = { key: string; kind: 'param' | 'const' | 'computed' }

export type Formula = {
  /** Schlüssel der Größe, die herauskommt */
  result: string
  tex: string
  /** Vorlage mit {schlüssel} für eingesetzte Zahlen (TeX) */
  sub: string
  ref: string
  vars: FormulaVar[]
  /** Summe, deren Glieder sich fast aufheben können: dann mit mehr Stellen eingesetzt (differenceDigits) */
  difference?: true
  /**
   * pnp und pFET: dieselbe Formel mit den Zeichen der Löcher (bzw. des n-Substrats), wo die Zeichen
   * im Text stehen; die Größen der Legende spiegelt MIRROR in quantities.ts.
   */
  mirror?: { tex: string; sub?: string }
}

/** Die Formel, wie sie gezeigt wird: beim pnp und pFET mit den gespiegelten Zeichen */
export function shownFormula(key: string, mirrored: boolean): Formula | undefined {
  const f = FORMULAS[key]
  if (!f || !mirrored || !f.mirror) return f
  return { ...f, tex: f.mirror.tex, sub: f.mirror.sub ?? f.sub }
}

/**
 * Stellen für eine Summe, deren Glieder sich fast aufheben: gerundet auf drei bliebe 0 oder ein
 * Vielfaches des gezeigten Werts
 */
export function differenceDigits(terms: readonly number[], result: number): number {
  const lost = Math.log10(Math.max(...terms.map(Math.abs)) / Math.abs(result))
  return lost > 1 && Number.isFinite(lost) ? Math.min(9, 3 + Math.ceil(lost)) : 3
}

/**
 * Die Vorlage mit Zahlen: nur die Größen der Legende werden eingesetzt; andere Gruppen wie das
 * {th} in U_{th} bleiben, wie sie sind. `number` gibt TeX für die Zahl oder null (unbekannt).
 */
export function fillFormula(f: Formula, number: (key: string) => string | null): string {
  const keys = new Set(f.vars.map((v) => v.key))
  return f.sub.replace(/\{([A-Za-z0-9_]+)\}/g, (whole, key: string) => (keys.has(key) ? (number(key) ?? key) : whole))
}

const p = (key: string): FormulaVar => ({ key, kind: 'param' })
const k = (key: string): FormulaVar => ({ key, kind: 'const' })
const c = (key: string): FormulaVar => ({ key, kind: 'computed' })

/**
 * Eine Gleichung auf mehreren Zeilen, umbrochen vor einem Rechenzeichen: mit langen Zahlen passt sie so
 * ganz ins Popover, auch auf dem Telefon (328 px), statt waagrecht zu scrollen. `rel` steht vor der ersten
 * Zeile. Eine Wurzel über mehrere Zeilen steht als [ … ]^{1/2}.
 */
const lines = (left: string, rel: string, first: string, ...rest: string[]) =>
  `\\begin{aligned}${left} &${rel} ${first}${rest.map((t) => ` \\\\ &\\quad ${t}`).join('')}\\end{aligned}`

/**
 * I_D des MOSFET: Kanalstrom (je Typ und Richtung) ohne den Strom I_BD der Substratdiode am Drain,
 * darunter F, das den Übergang in die Unterschwelle glättet. Umbrochen, damit es in das Popover passt.
 * `a` ist die Größe der Übersteuerung, `where` ihre Definition, wenn sie in der Formel nur a heißt.
 */
function drainCurrentFormula(o: { tex: [string, string, string]; sub: [string, string, string]; a: string; where?: string }): Formula {
  const lines = (first: string, rest: string[]) => `\\begin{aligned}I_D ={}& ${first}${rest.map((r) => ` \\\\ ${r}`).join('')}\\end{aligned}`
  return {
    result: 'ID',
    tex: lines(o.tex[0], [
      `&${o.tex[1]}`,
      `&\\cdot ${o.tex[2]}-I_{BD}`,
      ...(o.where ? [`a ={}& ${o.where}`] : []),
      'F(u) ={}& 2mU_T\\ln\\bigl(1+e^{u/2mU_T}\\bigr)',
    ]),
    sub: lines(o.sub[0], [
      `&${o.sub[1]}`,
      `&\\cdot ${o.sub[2]}`,
      '&- ({IBD})',
      'F(u) ={}& 2 \\cdot {m} \\cdot {UT}',
      '&\\cdot \\ln\\bigl(1+e^{u/(2 \\cdot {m} \\cdot {UT})}\\bigr)',
    ]),
    ref: 'S. 270–282, 320',
    vars: [c('K'), c(o.a), p('UDS'), c('lambdaM'), c('IBD'), c('m'), c('UT')],
  }
}

/**
 * g_m des MOSFET als Ableitung von I_D nach U_GS, mit demselben F wie dort: sie gilt überall und steht,
 * wo die Näherungen der Bereiche danebenliegen. `where` und `whereP` definieren a beim nFET und pFET.
 */
function gmNearFormula(sign: '' | '-', a: string, where: string, whereP: string): Formula {
  const tex = (w: string) =>
    `\\begin{aligned}g_m &= ${sign}K\\bigl[F(a)\\,F'(a)-F(b)\\,F'(b)\\bigr] \\\\ &\\quad \\cdot (1+\\lambda |U_{DS}|) \\\\ a &= ${w} \\\\ b &= a-|U_{DS}| \\\\ F(u) &= 2mU_T\\ln\\bigl(1+e^{u/2mU_T}\\bigr) \\\\ F'(u) &= \\frac{1}{1+e^{-u/2mU_T}}\\end{aligned}`
  const b = `{${a}} - |{UDS}|`
  return {
    result: 'gm',
    tex: tex(where),
    sub: `\\begin{aligned}g_m &= ${sign}{K} \\\\ &\\quad \\cdot \\bigl[F({${a}}) \\cdot F'({${a}}) \\\\ &\\quad - F(${b}) \\\\ &\\quad \\cdot F'(${b})\\bigr] \\\\ &\\quad \\cdot (1 + {lambdaM} \\cdot |{UDS}|) \\\\ F(u) &= 2 \\cdot {m} \\cdot {UT} \\\\ &\\quad \\cdot \\ln\\bigl(1+e^{u/(2 \\cdot {m} \\cdot {UT})}\\bigr) \\\\ F'(u) &= \\frac{1}{1+e^{-u/(2 \\cdot {m} \\cdot {UT})}}\\end{aligned}`,
    ref: 'derived: S. 278, 299',
    vars: [c('K'), c(a), p('UDS'), c('lambdaM'), c('m'), c('UT')],
    mirror: { tex: tex(whereP) },
  }
}

export const FORMULAS: Record<string, Formula> = {
  UT: { result: 'UT', tex: 'U_T = \\frac{k\\,T}{q}', sub: 'U_T = \\frac{{k} \\cdot {T}}{{q}}', ref: 'S. 81', vars: [k('k'), p('T'), k('q')] },
  ni: {
    result: 'ni',
    tex: 'n_i = \\sqrt{N_L N_V}\\;e^{-W_g/2kT}',
    sub: lines('n_i', '=', '\\sqrt{{NLT} \\cdot {NVT}}', '\\cdot e^{-{Wg}/(2 \\cdot {kT})}'),
    ref: 'S. 34–44',
    vars: [c('NLT'), c('NVT'), k('Wg'), c('kT')],
  },
  p0n: { result: 'p0', tex: 'p = \\frac{n_i^2}{N_D}', sub: 'p = \\frac{({ni})^2}{{ND}}', ref: 'S. 49–53', vars: [c('ni'), p('ND')] },
  n0p: { result: 'n0', tex: 'n = \\frac{n_i^2}{N_A}', sub: 'n = \\frac{({ni})^2}{{NA}}', ref: 'S. 49–53', vars: [c('ni'), p('NA')] },
  // Mit Licht kommt der mittlere Überschuss Δn̄ = Δp̄ zu beiden Dichten
  sigma: {
    result: 'sigma',
    tex: '\\sigma = q\\,\\big((n+\\overline{\\Delta n})\\,\\mu_n + (p+\\overline{\\Delta n})\\,\\mu_p\\big)',
    sub: lines('\\sigma', '=', '{q}', '\\cdot \\bigl[({n} + {dnMean})', '\\cdot {mun}', '+ ({p} + {dnMean})', '\\cdot {mup}\\bigr]'),
    ref: 'S. 73',
    vars: [k('q'), c('n'), c('dnMean'), c('mun'), c('p'), c('mup')],
  },
  jCrystal: {
    result: 'j',
    tex: 'j = q\\,\\big((n+\\overline{\\Delta n})\\,v_n + (p+\\overline{\\Delta n})\\,v_p\\big)',
    sub: lines('j', '=', '{q}', '\\cdot \\bigl[({n} + {dnMean})', '\\cdot ({vn})', '+ ({p} + {dnMean})', '\\cdot ({vp})\\bigr]'),
    ref: 'S. 73, 84',
    vars: [k('q'), c('n'), c('dnMean'), c('vn'), c('p'), c('vp')],
  },
  // Neutralität mit den ionisierten Störstellen und n·p = n_i²
  nMaj: {
    result: 'n',
    tex: 'n = \\frac{N_D^+-N_A^-}{2}+\\sqrt{\\left(\\frac{N_D^+-N_A^-}{2}\\right)^2+n_i^2}',
    sub: lines('n', '=', '\\frac{{NDp} - {NAm}}{2}', '+ \\Bigl[\\frac{({NDp} - {NAm})^2}{4}', '+ ({ni})^2\\Bigr]^{1/2}'),
    ref: 'S. 49–53',
    vars: [c('NDp'), c('NAm'), c('ni')],
  },
  pMaj: {
    result: 'p',
    tex: 'p = \\frac{N_A^--N_D^+}{2}+\\sqrt{\\left(\\frac{N_A^--N_D^+}{2}\\right)^2+n_i^2}',
    sub: lines('p', '=', '\\frac{{NAm} - {NDp}}{2}', '+ \\Bigl[\\frac{({NAm} - {NDp})^2}{4}', '+ ({ni})^2\\Bigr]^{1/2}'),
    ref: 'S. 49–53',
    vars: [c('NAm'), c('NDp'), c('ni')],
  },
  pMin: { result: 'p', tex: 'p = \\frac{n_i^2}{n}', sub: 'p = \\frac{({ni})^2}{{n}}', ref: 'S. 49–53', vars: [c('ni'), c('n')] },
  nMin: { result: 'n', tex: 'n = \\frac{n_i^2}{p}', sub: 'n = \\frac{({ni})^2}{{p}}', ref: 'S. 49–53', vars: [c('ni'), c('p')] },
  Dp: { result: 'Dp', tex: 'D_p = U_T\\,\\mu_p', sub: 'D_p = {UT} \\cdot {mup}', ref: 'S. 79, 92', vars: [c('UT'), c('mup')] },
  Dn: { result: 'Dn', tex: 'D_n = U_T\\,\\mu_n', sub: 'D_n = {UT} \\cdot {mun}', ref: 'S. 79, 92', vars: [c('UT'), c('mun')] },
  Lp: { result: 'Lp', tex: 'L_p = \\sqrt{D_p\\,\\tau_p}', sub: 'L_p = \\sqrt{{Dp} \\cdot {taup}}', ref: 'S. 92', vars: [c('Dp'), c('taup')] },
  Ln: { result: 'Ln', tex: 'L_n = \\sqrt{D_n\\,\\tau_n}', sub: 'L_n = \\sqrt{{Dn} \\cdot {taun}}', ref: 'S. 92', vars: [c('Dn'), c('taun')] },
  Ldiff: { result: 'Ldiff', tex: 'L = \\sqrt{D\\,\\tau}', sub: 'L = \\sqrt{{Da} \\cdot {tau}}', ref: 'S. 92', vars: [c('Da'), c('tau')] },
  taup: { result: 'taup', tex: '\\tau = \\frac{\\tau_0}{1+N/N_\\tau}', sub: '\\tau = \\frac{{tau0}}{1+{Nside}/{Ntau}}', ref: 'S. 84–92', vars: [p('tau0'), c('Nside'), k('Ntau')] },
  // Mit den Majoritäten wie gerechnet: bei Eigenleitung (Ge, heiß) ist p_p0 > N_A und U_D bleibt
  // positiv, wo U_T·ln(N_A N_D/n_i²) negativ würde
  UD: {
    result: 'UD',
    tex: 'U_D = U_T\\ln\\frac{p_{p0}\\,n_{n0}}{n_i^2} \\approx U_T\\ln\\frac{N_A N_D}{n_i^2}',
    sub: lines('U_D', '=', '{UT}', '\\cdot \\ln\\frac{{pp0} \\cdot {nn0}}{({ni})^2}'),
    ref: 'S. 116–119',
    vars: [c('UT'), c('pp0'), c('nn0'), c('ni')],
  },
  // Schottky: ebenso mit n_n0 statt N_D
  UDs: {
    result: 'UD',
    tex: 'U_D = \\Phi_B-\\frac{W_L-W_F}{q}',
    sub: 'U_D = {PhiB} - {UT} \\cdot \\ln\\frac{{NLT}}{{nn0}}',
    ref: 'S. 175–178',
    vars: [k('PhiB'), c('UT'), c('NLT'), c('nn0')],
  },
  // Weiter als bis U_j = U_D trägt die Formel nicht (starke Injektion): nach unten auf 1 mV begrenzt,
  // wie gerechnet
  barrier: {
    result: 'barrier',
    tex: '\\max(U_D - U,\\ 1\\,\\mathrm{mV})',
    sub: '\\max\\big({UD} - ({Uj}),\\ 1\\,\\mathrm{mV}\\big)',
    ref: 'S. 117',
    vars: [c('UD'), c('Uj')],
  },
  w: {
    result: 'w',
    tex: 'w = \\sqrt{\\frac{2\\varepsilon_0\\varepsilon_r}{q}\\,(U_D-U)\\left(\\frac1{N_D}+\\frac1{N_A}\\right)}',
    sub: lines('w', '=', '\\Bigl[\\frac{2 \\cdot {eps0} \\cdot {epsr}}{{q}}', '\\cdot {barrier}', '\\cdot \\Bigl(\\frac1{{ND}}', '+ \\frac1{{NA}}\\Bigr)\\Bigr]^{1/2}'),
    ref: 'S. 118–122',
    vars: [k('eps0'), k('epsr'), k('q'), c('barrier'), p('ND'), p('NA')],
  },
  // Durchgriff: die RLZ reicht bis an einen Kontakt, w ist die Summe der (dort begrenzten) Anteile
  wReach: { result: 'w', tex: 'w = w_p + w_n', sub: 'w = {wp} + {wn}', ref: 'derived: S. 118–122', vars: [c('wp'), c('wn')] },
  // Schottky-Diode: die RLZ liegt nur im n-Gebiet
  wS: {
    result: 'w',
    tex: 'w = \\sqrt{\\frac{2\\varepsilon_0\\varepsilon_r}{q\\,N_D}\\,(U_D-U)}',
    sub: lines('w', '=', '\\Bigl[\\frac{2 \\cdot {eps0} \\cdot {epsr}}{{q} \\cdot {ND}}', '\\cdot {barrier}\\Bigr]^{1/2}'),
    ref: 'S. 175–178',
    vars: [k('eps0'), k('epsr'), k('q'), c('barrier'), p('ND')],
  },
  Emax: {
    result: 'Emax',
    tex: '|E|_{max} = \\frac{q N_D w_n}{\\varepsilon_0\\varepsilon_r}',
    sub: lines('|E|_{max}', '=', '\\frac{{q} \\cdot {ND}}{{eps0} \\cdot {epsr}}', '\\cdot {wn}'),
    ref: 'S. 110–112',
    vars: [k('q'), p('ND'), c('wn'), k('eps0'), k('epsr')],
  },
  // Durchgriff: zum Dreieck kommt das gleichförmige Feld bis an den Kontakt; aus U_D − U = ∫|E| dx
  EmaxReach: {
    result: 'Emax',
    tex: '|E|_{max} = \\frac{U_D - U}{w} + \\frac{q\\,(N_A w_p^2 + N_D w_n^2)}{2\\varepsilon_0\\varepsilon_r\\,w}',
    sub: lines('|E|_{max}', '=', '\\frac{{barrier}}{{w}}', '+ \\frac{{q}}{{eps0} \\cdot {epsr}}', '\\cdot \\bigl[{NA} \\cdot ({wp})^2', '+ {ND} \\cdot ({wn})^2\\bigr]', '\\cdot \\frac{1}{2 \\cdot {w}}'),
    ref: 'derived: S. 110–112',
    vars: [c('barrier'), c('w'), k('q'), p('NA'), c('wp'), p('ND'), c('wn'), k('eps0'), k('epsr')],
  },
  Cs: { result: 'Cs', tex: "C'_s = \\frac{\\varepsilon_0\\varepsilon_r}{w}", sub: "C'_s = \\frac{{eps0} \\cdot {epsr}}{{w}}", ref: 'S. 154–161', vars: [k('eps0'), k('epsr'), c('w')] },
  // Eingesetzt werden die Überschüsse am Rand der RLZ, wie gerechnet; j_s·(e^(U/U_T) − 1) gilt nur bei
  // schwacher Injektion. Die übrigen Anteile stehen mit ihren Werten da, auch mit 0: in Sperr, mit Licht
  // und im Durchbruch trägt einer von ihnen den Strom
  j: {
    result: 'j',
    tex: "\\begin{aligned} j &= \\frac{qD_p\\,p'_n}{L'_p}+\\frac{qD_n\\,n'_p}{L'_n} \\\\ &\\quad + j_{RLZ} + j_{BR} + j_T + j_{ph} \\\\ &\\approx j_s\\left(e^{U/U_T}-1\\right) + \\ldots \\end{aligned}",
    sub: '\\begin{aligned} j &= \\frac{{q} \\cdot {Dp}}{{LpEff}} \\\\ &\\quad \\cdot ({pEdge}) \\\\ &\\quad + \\frac{{q} \\cdot {Dn}}{{LnEff}} \\\\ &\\quad \\cdot ({nEdge}) \\\\ &\\quad + ({jRLZ}) \\\\ &\\quad + ({jBR}) \\\\ &\\quad + ({jT}) \\\\ &\\quad + ({jph}) \\end{aligned}',
    ref: 'S. 120–140, 189',
    vars: [k('q'), c('Dp'), c('pEdge'), c('LpEff'), c('Dn'), c('nEdge'), c('LnEff'), c('jRLZ'), c('jBR'), c('jT'), c('jph')],
  },
  // Schottky: thermische Emission (Richardson), dazu die kleinen Anteile der Löcher und der RLZ
  jS: {
    result: 'j',
    tex: '\\begin{aligned} j &= A^{**}T_j^2\\,e^{-\\Phi_B/U_T}\\left(e^{U/U_T}-1\\right) \\\\ &\\quad + j_p + j_{RLZ} + j_{BR} + j_{ph} \\end{aligned}',
    // mit der Temperatur des Übergangs, wie gerechnet (Eigenerwärmung)
    sub: '\\begin{aligned} j &= {Astar} \\cdot ({Tj})^2 \\\\ &\\quad \\cdot e^{-{PhiB}/{UT}} \\cdot \\left(e^{{Uj}/{UT}}-1\\right) \\\\ &\\quad + ({jpS}) \\\\ &\\quad + ({jRLZ}) \\\\ &\\quad + ({jBR}) \\\\ &\\quad + ({jph}) \\end{aligned}',
    ref: 'S. 175–178',
    vars: [k('Astar'), c('Tj'), k('PhiB'), c('UT'), c('Uj'), c('jpS'), c('jRLZ'), c('jBR'), c('jph')],
  },
  js: {
    result: 'js',
    tex: 'j_s = \\frac{qD_pp_{n0}}{L\'_p}+\\frac{qD_nn_{p0}}{L\'_n}',
    sub: 'j_s = \\frac{{q} \\cdot {Dp} \\cdot {pn0}}{{LpEff}}+\\frac{{q} \\cdot {Dn} \\cdot {np0}}{{LnEff}}',
    ref: 'S. 120–128, 189',
    vars: [k('q'), c('Dp'), c('pn0'), c('LpEff'), c('Dn'), c('np0'), c('LnEff')],
  },
  gd: { result: 'gd', tex: "g'_d = \\frac{dj}{dU} \\approx \\frac{j}{U_T}", sub: "g'_d \\approx \\frac{{j}}{{UT}}", ref: 'S. 150–153', vars: [c('j'), c('UT')] },
  UBR: {
    result: 'UBR',
    tex: 'U_{BR} = 60\\,\\mathrm V\\left(\\frac{W_g}{1{,}1\\,\\mathrm{eV}}\\right)^{3/2}\\left(\\frac{N_{eff}}{10^{16}\\,\\mathrm{cm^{-3}}}\\right)^{-3/4}',
    sub: 'U_{BR} = {UBR0} \\cdot \\left(\\frac{{Wg}}{{WgBR}}\\right)^{{expBRg}} \\cdot \\left(\\frac{{Neff}}{{NBR}}\\right)^{-{expBRN}}',
    ref: 'S. 143–149',
    vars: [k('UBR0'), k('Wg'), k('WgBR'), k('expBRg'), c('Neff'), k('NBR'), k('expBRN')],
  },
  lambda: { result: 'lambda', tex: '\\lambda = \\frac{h\\,c}{W_g}', sub: '\\lambda = \\frac{{h} \\cdot {c}}{{Wg} \\cdot {q}}', ref: 'S. 86, 180', vars: [k('h'), k('c'), k('Wg'), k('q')] },
  // Bipolartransistor
  wB: {
    result: 'wB',
    tex: 'w_B = W_B - w_{BE,B} - w_{BC,B}',
    sub: 'w_B = {WB} - {bBE} - {bBC}',
    ref: 'S. 201–202',
    vars: [p('WB'), c('bBE'), c('bBC')],
  },
  // Die Ströme an den Klemmen: Knotenregel und Stromverstärkung
  jEsum: { result: 'jE', difference: true, tex: 'j_E = j_C + j_B', sub: lines('j_E', '=', '{jC}', '+ ({jB})'), ref: 'S. 190', vars: [c('jC'), c('jB')] },
  jBdiff: { result: 'jB', difference: true, tex: 'j_B = j_E - j_C', sub: lines('j_B', '=', '{jE}', '- ({jC})'), ref: 'S. 190', vars: [c('jE'), c('jC')] },
  jCdiff: { result: 'jC', difference: true, tex: 'j_C = j_E - j_B', sub: lines('j_C', '=', '{jE}', '- ({jB})'), ref: 'S. 190', vars: [c('jE'), c('jB')] },
  jCgain: { result: 'jC', tex: 'j_C = B\\,j_B', sub: 'j_C = {B} \\cdot ({jB})', ref: 'S. 198', vars: [c('B'), c('jB')] },
  B: { result: 'B', tex: 'B = \\frac{I_C}{I_B} = \\frac{A_V}{1-A_V}', sub: 'B = \\frac{{jC}}{{jB}}', ref: 'S. 198, 205', vars: [c('jC'), c('jB')] },
  Bshort: {
    result: 'B',
    tex: '\\frac1B \\approx \\frac{D_p\\,w_B\\,N_A^B}{D_n\\,L_p\\,N_D^E}+\\frac{w_B^2}{2L_{nB}^2}',
    sub: '\\frac1B \\approx \\frac{{DE} \\cdot {wB} \\cdot {NB}}{{DB} \\cdot {LE} \\cdot {NE}}+\\frac{({wB})^2}{2 \\cdot ({LB})^2}',
    ref: 'S. 205',
    vars: [c('DE'), c('wB'), p('NB'), c('DB'), c('LE'), p('NE'), c('LB')],
    mirror: { tex: '\\frac1B \\approx \\frac{D_n\\,w_B\\,N_D^B}{D_p\\,L_n\\,N_A^E}+\\frac{w_B^2}{2L_{pB}^2}' },
  },
  gamma: { result: 'gamma', tex: '\\gamma = \\frac{j_{nE}}{j_E}', sub: '\\gamma = \\frac{{jnE}}{{jE}}', ref: 'S. 190', vars: [c('jnE'), c('jE')], mirror: { tex: '\\gamma = \\frac{j_{pE}}{j_E}' } },
  // Eingesetzt wird das Verhältnis der Ströme, wie gerechnet; 1/cosh gilt nur aktiv-normal
  alphaT: {
    result: 'alphaT',
    tex: '\\alpha_T = \\frac{j_{nC}}{j_{nE}} \\approx \\frac{1}{\\cosh(w_B/L_n)}',
    sub: '\\alpha_T = \\frac{{jnC}}{{jnE}}',
    ref: 'S. 191',
    vars: [c('jnC'), c('jnE')],
    mirror: { tex: '\\alpha_T = \\frac{j_{pC}}{j_{pE}} \\approx \\frac{1}{\\cosh(w_B/L_p)}' },
  },
  // Beträge: beim pnp sind j_C und j_B negativ, g_m und r_BE nicht
  gm: { result: 'gm', tex: 'g_m = \\frac{dI_C}{dU_{BE}} \\approx \\frac{|I_C|}{U_T}', sub: 'g_m \\approx \\frac{|{jC}|}{{UT}}', ref: 'S. 213–216', vars: [c('jC'), c('UT')] },
  rBE: { result: 'rBE', tex: 'r_{BE} = \\frac{U_T}{|I_B|}', sub: 'r_{BE} = \\frac{{UT}}{|{jB}|}', ref: 'S. 216', vars: [c('UT'), c('jB')] },
  rCE: { result: 'rCE', tex: 'r_{CE} \\approx \\frac{U_{ea}}{|I_C|}', sub: 'r_{CE} \\approx \\frac{{Uea}}{|{jC}|}', ref: 'S. 201–202', vars: [c('Uea'), c('jC')] },
  fT: { result: 'fT', tex: 'f_T \\approx \\beta_0\\,f_\\beta,\\quad f_\\beta = \\frac{1}{2\\pi r_{BE}C}', sub: 'f_T \\approx {beta} \\cdot {fbeta}', ref: 'S. 228–231', vars: [c('beta'), c('fbeta')] },
  LB: {
    result: 'Ln',
    tex: 'L_n = \\sqrt{D_n\\,\\tau_n}',
    sub: 'L_n = \\sqrt{{DB} \\cdot {tauBase}}',
    ref: 'S. 92',
    vars: [c('DB'), c('tauBase')],
    mirror: { tex: 'L_p = \\sqrt{D_p\\,\\tau_p}', sub: 'L_p = \\sqrt{{DB} \\cdot {tauBase}}' },
  },
  // MOSFET
  Cox: { result: 'Cox', tex: "C'_{ox} = \\frac{\\varepsilon_0\\varepsilon_{ox}}{d_{ox}}", sub: "C'_{ox} = \\frac{{eps0} \\cdot {epsox}}{{dox}}", ref: 'S. 264', vars: [k('eps0'), k('epsox'), p('dox')] },
  CoxTotal: { result: 'CoxTotal', tex: "C_{ox} = C'_{ox}\\,W L", sub: "C_{ox} = {Cox} \\cdot {W} \\cdot {L}", ref: 'S. 264, 282', vars: [c('Cox'), c('W'), p('L')] },
  Uth: {
    result: 'Uth',
    // φ_b bei 300 K: die Temperatur steckt im letzten Glied c_T·(T − 300 K)
    tex: lines('U_{th}', '=', 'U_{t0}', '+\\gamma\\left(\\sqrt{2\\varphi_{b,300}-U_{BS}}-\\sqrt{2\\varphi_{b,300}}\\right)', '-\\sigma U_{DS}+c_T(T-300\\,\\mathrm K)'),
    sub: lines('U_{th}', '=', '{Ut0}', '+ {gammaBody}', '\\cdot \\bigl[\\sqrt{2 \\cdot {phib300} - ({UBS})}', '- \\sqrt{2 \\cdot {phib300}}\\bigr]', '- {sigmaD} \\cdot {UDS}', '+ ({cT}) \\cdot ({T} - 300\\,\\mathrm K)'),
    ref: 'S. 301–304, 321',
    vars: [c('Ut0'), c('gammaBody'), c('phib300'), p('UBS'), c('sigmaD'), p('UDS'), k('cT'), p('T')],
  },
  Ut0: {
    result: 'Ut0',
    tex: "U_{t0} = \\Phi_{MH}+\\varphi_{b,300}+\\gamma\\sqrt{2\\varphi_{b,300}}-\\frac{q\\,N_K\\,d_K}{C'_{ox}}",
    sub: "U_{t0} = {PhiMH} + {phib300} + {gammaBody} \\cdot \\sqrt{2 \\cdot {phib300}} - \\frac{{q} \\cdot {NK} \\cdot {dK}}{{Cox}}",
    ref: 'S. 264, 321',
    vars: [k('PhiMH'), c('phib300'), c('gammaBody'), k('q'), p('NK'), k('dK'), c('Cox')],
  },
  phib: {
    result: 'phib',
    tex: '\\varphi_b = U_T\\ln\\frac{N_A}{n_i}',
    sub: '\\varphi_b = {UT} \\cdot \\ln\\frac{{NA}}{{ni}}',
    ref: 'S. 321',
    vars: [c('UT'), p('NA'), c('ni')],
    mirror: { tex: '\\varphi_b = U_T\\ln\\frac{N_D}{n_i}' },
  },
  ID: drainCurrentFormula({
    tex: ['\\frac K2\\bigl[F(U_{GS}-U_{th})^2', '-F(U_{GS}-U_{th}-U_{DS})^2\\bigr]', '(1+\\lambda U_{DS})'],
    sub: ['\\frac{{K}}{2} \\cdot \\bigl[F({a})^2', '- F({a} - ({UDS}))^2\\bigr]', '(1 + {lambdaM} \\cdot {UDS})'],
    a: 'a',
  }),
  K: {
    result: 'K',
    tex: "K = \\mu_n\\,C'_{ox}\\,\\frac WL",
    sub: "K = {muCh} \\cdot {Cox} \\cdot \\frac{{W}}{{L}}",
    ref: 'S. 278–280',
    vars: [c('muCh'), c('Cox'), c('W'), p('L')],
    mirror: { tex: "K = \\mu_p\\,C'_{ox}\\,\\frac WL" },
  },
  UDSsat: { result: 'UDSsat', tex: 'U_{DSsat} = \\max(U_{GS}-U_{th},\\,0)', sub: 'U_{DSsat} = \\max({UGS} - ({Uth}),\\,0)', ref: 'S. 268', vars: [p('UGS'), c('Uth')] },
  // Steilheit je Arbeitsbereich: unter der Schwelle, im Widerstandsbereich, in der Sättigung. Unter der
  // Schwelle kann die Substratdiode den größten Teil von I_D tragen, das Gate steuert nur den Kanalstrom.
  // Zwischen den Bereichen, vor allem um die Schwelle, stimmt keine der drei (dort die Ableitung selbst: gmNear)
  gmSub: { result: 'gm', tex: 'g_m \\approx \\frac{|I_K|}{m\\,U_T},\\quad I_K = I_D+I_{BD}', sub: 'g_m \\approx \\frac{|{Ich}|}{{m} \\cdot {UT}}', ref: 'S. 299', vars: [c('Ich'), c('m'), c('UT')] },
  gmTri: {
    result: 'gm',
    tex: 'g_m \\approx K\\,|U_{DS}|\\,(1+\\lambda |U_{DS}|)',
    sub: lines('g_m', '\\approx', '{K} \\cdot |{UDS}|', '\\cdot (1 + {lambdaM} \\cdot |{UDS}|)'),
    ref: 'S. 278',
    vars: [c('K'), p('UDS'), c('lambdaM')],
  },
  gmSat: {
    result: 'gm',
    tex: '\\begin{aligned}g_m &\\approx K\\,(U_{GS}-U_{th})(1+\\lambda |U_{DS}|) \\\\ &= \\sqrt{2K|I_K|(1+\\lambda |U_{DS}|)} \\\\ I_K &= I_D+I_{BD}\\end{aligned}',
    sub: lines('g_m', '\\approx', '{K} \\cdot {a}', '\\cdot (1 + {lambdaM} \\cdot |{UDS}|)'),
    ref: 'S. 278',
    vars: [c('K'), c('a'), c('lambdaM'), p('UDS')],
    mirror: { tex: '\\begin{aligned}g_m &\\approx K\\,(U_{th}-U_{GS})(1+\\lambda |U_{DS}|) \\\\ &= \\sqrt{2K|I_K|(1+\\lambda |U_{DS}|)} \\\\ I_K &= I_D+I_{BD}\\end{aligned}' },
  },
  gmNear: gmNearFormula('', 'a', 'U_{GS}-U_{th}', 'U_{th}-U_{GS}'),
  Eox: { result: 'Eox', tex: '|E_{ox}| = \\frac{|U_{ox}|}{d_{ox}}', sub: '|E_{ox}| = \\frac{|{Uox}|}{{dox}}', ref: 'S. 282', vars: [c('Uox'), p('dox')] },
  S: { result: 'S', tex: 'S = m\\,U_T\\ln 10', sub: 'S = {m} \\cdot {UT} \\cdot \\ln 10', ref: 'S. 299, Zusatz MOS S. 72', vars: [c('m'), c('UT')] },
}

// pFET: dieselben Gleichungen mit gespiegelten Spannungen (U → −U), eingesetzt werden die echten,
// negativen Werte wie auf der Werkbank
FORMULAS.UthP = {
  ...FORMULAS.Uth,
  tex: lines('U_{th}', '=', 'U_{t0}', '-\\gamma\\left(\\sqrt{2\\varphi_{b,300}+U_{BS}}-\\sqrt{2\\varphi_{b,300}}\\right)', '-\\sigma U_{DS}-c_T(T-300\\,\\mathrm K)'),
  sub: lines('U_{th}', '=', '{Ut0}', '- {gammaBody}', '\\cdot \\bigl[\\sqrt{2 \\cdot {phib300} + ({UBS})}', '- \\sqrt{2 \\cdot {phib300}}\\bigr]', '- {sigmaD} \\cdot ({UDS})', '- ({cT}) \\cdot ({T} - 300\\,\\mathrm K)'),
}
FORMULAS.UDSsatP = {
  ...FORMULAS.UDSsat,
  tex: 'U_{DSsat} = \\min(U_{GS}-U_{th},\\,0)',
  sub: 'U_{DSsat} = \\min({UGS} - ({Uth}),\\,0)',
}
FORMULAS.IDP = drainCurrentFormula({
  tex: ['{-}\\frac K2\\bigl[F(U_{th}-U_{GS})^2', '-F(U_{th}-U_{GS}+U_{DS})^2\\bigr]', '(1-\\lambda U_{DS})'],
  sub: ['{-}\\frac{{K}}{2} \\cdot \\bigl[F({a})^2', '- F({a} + ({UDS}))^2\\bigr]', '(1 - {lambdaM} \\cdot ({UDS}))'],
  a: 'a',
})
// U_DS gegen die Richtung des Kanals (nFET mit U_DS < 0, pFET mit U_DS > 0): Source und Drain tauschen,
// die Übersteuerung a zählt vom Drain aus
FORMULAS.IDrev = drainCurrentFormula({
  tex: ['{-}\\frac K2\\bigl[F(a)^2', '-F(a+U_{DS})^2\\bigr]', '(1-\\lambda U_{DS})'],
  sub: ['{-}\\frac{{K}}{2} \\cdot \\bigl[F({aRev})^2', '- F({aRev} + ({UDS}))^2\\bigr]', '(1 - {lambdaM} \\cdot ({UDS}))'],
  a: 'aRev',
  where: 'U_{GD}-U_{th}(U_{BD},U_{SD})',
})
FORMULAS.IDPrev = drainCurrentFormula({
  tex: ['\\frac K2\\bigl[F(a)^2', '-F(a-U_{DS})^2\\bigr]', '(1+\\lambda U_{DS})'],
  sub: ['\\frac{{K}}{2} \\cdot \\bigl[F({aRev})^2', '- F({aRev} - {UDS})^2\\bigr]', '(1 + {lambdaM} \\cdot {UDS})'],
  a: 'aRev',
  where: 'U_{th}(U_{BD},U_{SD})-U_{GD}',
})
// Mit vertauschten Anschlüssen gilt die gezeigte Schwelle für U_DS = 0 (ohne den Durchgriff σ·U_DS)
for (const key of ['Uth', 'UthP']) {
  const f = FORMULAS[key]
  FORMULAS[`${key}0`] = { ...f, sub: f.sub.replace('({UDS})', '0').replace('{UDS}', '0'), vars: f.vars.filter((v) => v.key !== 'UDS') }
}
// …und mit vertauschten Anschlüssen fließt der Strom rückwärts: die Steilheit wechselt ihr Vorzeichen,
// die Sättigung liegt bei der Übersteuerung a des getauschten Kanals
for (const key of ['gmSub', 'gmTri']) {
  const f = FORMULAS[key]
  const neg = (t: string) => t.replace(/\\approx /, '\\approx -')
  FORMULAS[`${key}Rev`] = { ...f, tex: neg(f.tex), sub: neg(f.sub), mirror: f.mirror && { tex: neg(f.mirror.tex), sub: f.mirror.sub && neg(f.mirror.sub) } }
}
// a ist dort nicht U_GS − U_th: die Formel nennt a, beim nFET wie beim pFET
FORMULAS.gmSatRev = {
  ...FORMULAS.gmSat,
  tex: '\\begin{aligned}g_m &\\approx -K\\,a\\,(1+\\lambda |U_{DS}|) \\\\ &= -\\sqrt{2K|I_K|(1+\\lambda |U_{DS}|)} \\\\ I_K &= I_D+I_{BD}\\end{aligned}',
  sub: lines('g_m', '\\approx', '-{K} \\cdot {aRev}', '\\cdot (1 + {lambdaM} \\cdot |{UDS}|)'),
  vars: [c('K'), c('aRev'), c('lambdaM'), p('UDS')],
  mirror: undefined,
}
FORMULAS.gmNearRev = gmNearFormula('-', 'aRev', 'U_{GD}-U_{th}(U_{BD},U_{SD})', 'U_{th}(U_{BD},U_{SD})-U_{GD}')
FORMULAS.UDSsatRev = { ...FORMULAS.UDSsat, tex: 'U_{DSsat} = \\max(a,\\,0)', sub: 'U_{DSsat} = \\max({aRev},\\,0)', vars: [c('aRev')] }
FORMULAS.UDSsatRevP = { ...FORMULAS.UDSsat, tex: 'U_{DSsat} = -\\max(a,\\,0)', sub: 'U_{DSsat} = -\\max({aRev},\\,0)', vars: [c('aRev')] }

/** Die Formel des Drainstroms nach Typ und Richtung */
export function drainCurrentKey(pfet: boolean, swapped: boolean): string {
  return `ID${pfet ? 'P' : ''}${swapped ? 'rev' : ''}`
}

/**
 * Formeln des MOSFET passend zu Typ, Richtung und Arbeitsbereich. Liegt die Näherung für g_m um mehr als
 * ein Zehntel neben dem gezeigten Wert, steht statt ihr die Ableitung: genau an der Schwelle (dorthin führt
 * die Marke am Regler) gäbe K·(U_GS − U_th) sonst 0.
 */
export function mosfetFormulas(s: Pick<MosfetState, 'params' | 'a' | 'swapped' | 'K' | 'lambda' | 'm' | 'mat' | 'Ich' | 'gm'>): { Uth: string; UDSsat: string; gm: string; ID: string } {
  const pfet = s.params.type === 'pfet'
  const rev = s.swapped
  const UDS = Math.abs(s.params.UDS)
  const [region, approx] =
    s.a <= 0 ? ['gmSub', Math.abs(s.Ich) / (s.m * s.mat.UT)] : [UDS < s.a ? 'gmTri' : 'gmSat', s.K * Math.min(UDS, s.a) * (1 + s.lambda * UDS)]
  const shown = Math.abs(s.gm)
  const gm = Math.abs(approx - shown) > 0.1 * shown ? 'gmNear' : region
  return {
    Uth: `${pfet ? 'UthP' : 'Uth'}${rev ? '0' : ''}`,
    UDSsat: rev ? (pfet ? 'UDSsatRevP' : 'UDSsatRev') : pfet ? 'UDSsatP' : 'UDSsat',
    gm: `${gm}${rev ? 'Rev' : ''}`,
    ID: drainCurrentKey(pfet, rev),
  }
}
