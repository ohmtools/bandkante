import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'

import { Sub } from '@/components/sub'
import { formatRef, ValueField } from '@/components/bench/fields'
import { lensName } from '@/components/bench/sim-root'
import { Track } from '@/components/bench/track'
import { Button } from '@/components/ui/button'
import { m } from '@/i18n'
import type { Constants, Material } from '@/lib/constants'
import { EFFECTS, type Effect } from '@/lib/effects'
import { easeInOut, reducedMotion, slideIn } from '@/lib/ohmtools/motion'
import { PARAMS } from '@/lib/params'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'
import type { Params } from '@/sims/types'

type Step = {
  key: string
  title: string
  text: string
  ref?: string
  id?: string
  patch: Params
  before?: Params
  lens?: string
  chart?: string
  atoms?: boolean
}

/** Die zusätzlichen Schritte je Simulation (Abschnitt 13); `at`: vor welchem Effekt */
const INTRO: Record<Sim, { key: string; patch: Params; lens?: string; chart?: string; at?: string; atoms?: boolean }[]> = {
  crystal: [
    { key: 'bandsForm', patch: {}, lens: 'bands', atoms: true },
    { key: 'classes', patch: {}, chart: 'gaps' },
    { key: 'bond', patch: { material: 'Si', ND: 0, NA: 0, T: 400 }, lens: 'bands' },
    { key: 'dopants', patch: { material: 'Si', ND: 1e16, NA: 0 }, lens: 'bands' },
    { key: 'diffusionBox', patch: { light: 0.3, U: 0, lamp: 0.5 }, lens: 'densities', at: 'K2.1' },
  ],
  junction: [
    { key: 'thoughtExperiment', patch: { U: 0 }, lens: 'densities' },
    { key: 'driftDiffusion', patch: { U: 0 }, lens: 'bands' },
  ],
  bipolar: [
    { key: 'structure', patch: {}, lens: 'bands' },
    { key: 'parts', patch: {}, lens: 'currents' },
  ],
  mosfet: [
    { key: 'structure', patch: {}, lens: 'cross' },
    { key: 'capacitor', patch: { UGS: 1.5, UDS: 0.1 }, lens: 'along' },
  ],
}

export function guideSteps(sim: Sim): Step[] {
  const intro = INTRO[sim]
  const effects = EFFECTS[sim] as Effect<Params>[]
  const steps: Step[] = []
  const pushIntro = (i: (typeof intro)[number]) => {
    const t = m.guideTexts[`${sim}.${i.key}`]
    steps.push({ key: i.key, title: t.title, text: t.text, patch: i.patch, lens: i.lens, chart: i.chart, atoms: i.atoms })
  }
  for (const i of intro.filter((x) => !x.at)) pushIntro(i)
  for (const e of effects) {
    for (const i of intro.filter((x) => x.at === e.id)) pushIntro(i)
    const t = m.effects[`${sim}.${e.key}`]
    steps.push({ key: e.key, id: e.id, title: t?.title ?? e.key, text: t?.text ?? '', ref: e.ref, patch: e.patch as Params, before: e.before as Params | undefined, lens: e.lens, chart: e.chart })
  }
  return steps
}

/**
 * Anleitung: je Simulation eine Folge von Schritten, ein Schritt je Effekt. Beim Wechsel gleiten die
 * Regler in die neuen Werte und die passende Linse öffnet sich; der Text kommt von der Seite. Die
 * Werkbank bleibt sichtbar und bedienbar; Schließen lässt die Parameter stehen.
 */
export function GuidePanel({
  sim,
  params,
  apply,
  constantsChanged,
  constants,
  initial,
  index,
  setIndex,
  edits,
  compact = false,
  onClose,
}: {
  sim: Sim
  /** die aktuellen Parameter: von dort gleiten die Regler */
  params: Params
  apply: (p: Params, lens?: string, chart?: string) => void
  constantsChanged: boolean
  /** für die Bereiche der Spannungsregler (hängen wie das Material an W_g) */
  constants: Constants
  initial: Params
  /** der Schritt, je Simulation in App gemerkt: die Anleitung baut sich beim Schließen und Drehen ab */
  index: number
  setIndex: (i: number) => void
  /** zählt die Änderungen von Hand (App): danach gleitet und setzt der Schritt nichts mehr */
  edits: RefObject<number>
  compact?: boolean
  onClose?: () => void
}) {
  const steps = useMemo(() => guideSteps(sim), [sim])
  const dir = useRef<1 | -1>(1)
  const textRef = useRef<HTMLDivElement>(null)
  const current = useRef<Params>(params)
  useEffect(() => {
    current.current = params
  }, [params])
  const step = steps[Math.min(index, steps.length - 1)]
  // Ein neuer Schritt bricht das Gleiten und das verzögerte Setzen des vorigen ab, ebenso das Schließen
  const raf = useRef(0)
  const timeout = useRef(0)
  const cancel = () => {
    cancelAnimationFrame(raf.current)
    window.clearTimeout(timeout.current)
  }
  useEffect(() => cancel, [])
  // Stand von `edits`, als der Schritt begann
  const seen = useRef(0)

  // Die Regler gleiten in die neuen Werte (Positionen der Regler), dann bleibt der Schritt stehen
  const glide = (from: Params, to: Params, done?: () => void) => {
    const specs = PARAMS[sim]
    if (reducedMotion()) {
      apply(to)
      done?.()
      return
    }
    const start = performance.now()
    const dur = 700
    const frame = (now: number) => {
      if (edits.current !== seen.current) return
      const k = easeInOut(Math.min(1, (now - start) / dur))
      const p: Params = {}
      for (const sp of specs) {
        const a = from[sp.key]
        const b = to[sp.key]
        if (typeof a === 'number' && typeof b === 'number' && sp.kind !== 'choice') {
          // Spannungen auf dem Regler des Materials (und der Konstanten); wechselt das Material
          // unterwegs, gleitet der Wert selbst (sonst spränge er beim Wechsel der Skala)
          const ma = from.material as Material | undefined
          const mb = to.material as Material | undefined
          if (sp.kind === 'voltage' && ma !== mb) p[sp.key] = k >= 1 ? b : a + (b - a) * k
          else {
            const pa = sp.toPos(a, constants, mb)
            const pb = sp.toPos(b, constants, mb)
            p[sp.key] = k >= 1 ? b : sp.fromPos(pa + (pb - pa) * k, constants, mb)
          }
        } else p[sp.key] = k >= 0.5 ? b : a
      }
      for (const extra of ['lamp', 'cut']) if (extra in to) p[extra] = to[extra]
      apply(p)
      if (k < 1) raf.current = requestAnimationFrame(frame)
      else done?.()
    }
    raf.current = requestAnimationFrame(frame)
  }

  const go = (i: number) => {
    const next = steps[Math.max(0, Math.min(steps.length - 1, i))]
    cancel()
    seen.current = edits.current
    dir.current = i >= index ? 1 : -1
    setIndex(Math.max(0, Math.min(steps.length - 1, i)))
    const target = { ...initial, ...next.patch }
    const before = next.before ? { ...initial, ...next.before } : null
    apply({}, next.lens, next.chart)
    if (next.key === 'thoughtExperiment') window.dispatchEvent(new Event('bandkante:intro'))
    if (before) {
      glide(current.current, before, () => {
        timeout.current = window.setTimeout(() => {
          if (edits.current === seen.current) apply(target)
        }, 900)
      })
    } else glide(current.current, target)
  }

  useLayoutEffect(() => {
    if (textRef.current) slideIn(textRef.current, dir.current)
  }, [index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      // Regler und Griffe lassen Alt+Pfeil liegen, dort gilt der Schritt auch
      if (t?.closest('input, textarea')) return
      if (!e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
      // Alt+← wäre sonst „Zurück“ im Browser
      e.preventDefault()
      go(index + (e.key === 'ArrowRight' ? 1 : -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={compact ? 'flex min-h-0 flex-1 flex-col gap-2' : 'flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden pb-4'}>
      {/* in einer niedrigen Werkbank (Telefon hochkant) und quer braucht der Text die Zeilen; das Symbol im Header sagt es auch */}
      {constantsChanged && <p className="text-xs text-warning short:hidden [@container(height<28.75rem)]:hidden">{m.constantsInGuide}</p>}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className={cn('font-mono text-xs text-muted-foreground', compact && 'short:whitespace-nowrap')}>{m.guideStep(index + 1, steps.length)}</span>
        {/* quer auf dem Telefon steht der Titel in dieser Zeile: die zwei Zeilen darunter gehören dem Text */}
        {compact && (
          <span aria-hidden className="mr-auto hidden min-w-0 pl-2 font-semibold text-balance short:block short:leading-4">
            <Sub text={step.title} />
            {step.id && <span className="font-mono text-xs font-normal text-muted-foreground"> {step.id}</span>}
          </span>
        )}
        <div className="flex gap-1">
          {/* Einstellen auch auf Telefon und Tablet: sonst gab es Schritt 1 nur über Weiter und Zurück */}
          {compact && (
            <Button variant="outline" size="sm" className="h-9 short:h-8" onClick={() => go(index)}>
              {m.guideApply}
            </Button>
          )}
          {onClose && (
            <Button variant="ghost" size="icon" className="short:size-8" aria-label={m.close} onClick={onClose}>
              <X />
            </Button>
          )}
          <Button variant="outline" size="icon" className="short:size-8" aria-label={m.guidePrevious} disabled={index === 0} onClick={() => go(index - 1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon" className="short:size-8" aria-label={m.guideNext} disabled={index === steps.length - 1} onClick={() => go(index + 1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div ref={textRef} className={compact ? 'relative flex max-h-28 min-h-0 flex-col gap-1 overflow-x-hidden overflow-y-auto text-sm compact:max-h-40 short:max-h-10' : 'flex flex-col gap-2'} aria-live="polite">
        <h3 className={compact ? 'flex items-baseline gap-2 font-semibold short:sr-only' : 'flex items-baseline gap-2 text-base font-semibold'}>
          <Sub text={step.title} />
          {step.id && <span className="font-mono text-xs font-normal text-muted-foreground">{step.id}</span>}
        </h3>
        <p><Sub text={step.text} /></p>
        {step.ref && <p className="font-mono text-xs text-muted-foreground">{formatRef(step.ref)}</p>}
        <p className="text-xs text-muted-foreground">
          {m.guideLook} <Sub text={step.chart ? m.guideLookChart(m.charts[step.chart]) : step.lens ? m.guideLookLens(lensName(step.lens)) : m.guideLookDevice} />
        </p>
        {step.atoms && !compact && <AtomBands />}
        {step.atoms && compact && <AtomBands small />}
      </div>
      {!compact && (
        <Button variant="outline" className="self-start" onClick={() => go(index)}>
          {m.guideApply}
        </Button>
      )}
    </div>
  )
}

/** Schritt 1 des Halbleiters: 3s- und 3p-Niveaus spalten auf, wenn sich die Atome annähern (S. 24–25) */
function AtomBands({ small = false }: { small?: boolean }) {
  const [d, setD] = useState(0.15)
  const W = 260
  const H = small ? 90 : 150
  // Abstand d: 1 weit weg (scharfe Niveaus), 0 Gitterabstand (Bänder mit Lücke)
  const spread = (1 - d) ** 2
  const level = (y0: number, color: string, n: number, dir: number) =>
    Array.from({ length: n }, (_, i) => {
      const off = ((i / (n - 1) - 0.5) * 50 + dir * 18) * spread * (H / 150)
      return <line key={`${y0}-${i}`} x1={110} x2={W - 10} y1={y0 + off} y2={y0 + off} stroke={color} strokeWidth={1} opacity={0.8} />
    })
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <svg viewBox={`0 0 ${W} ${H + 14}`} className={small ? 'w-full max-w-80' : 'w-full'} role="img" aria-label={m.guideTexts['crystal.bandsForm'].title}>
        {level(H * 0.33, 'var(--kind-ue-border)', 12, -1)}
        {level(H * 0.67, 'var(--kind-pr-border)', 12, 1)}
        <text x={10} y={H * 0.33 + 4} className="fill-current font-mono text-[11px]">3p</text>
        <text x={10} y={H * 0.67 + 4} className="fill-current font-mono text-[11px]">3s</text>
        <text x={10} y={11} className="fill-[var(--muted-foreground)] text-[11px]">{m.guideEnergy}</text>
        <text x={W - 10} y={H + 10} textAnchor="end" className="fill-[var(--muted-foreground)] text-[11px]">{m.guideStates}</text>
      </svg>
      <div className="flex h-6 items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{m.guideAtomDistance}</span>
        <ValueField
          value={d}
          display={`${Math.round(d * 100)} %`}
          label={m.guideAtomDistance}
          min={0}
          max={1}
          unit="%"
          toInternal={(x) => x / 100}
          fromInternal={(x) => x * 100}
          onChange={setD}
        />
      </div>
      <Track pos={d} onChange={setD} label={m.guideAtomDistance} valueText={`${Math.round(d * 100)} %`} />
    </div>
  )
}
