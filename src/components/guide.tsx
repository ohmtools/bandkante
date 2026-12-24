import { ChartLine, ChevronLeft, ChevronRight, X } from 'lucide-react'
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

const INTRO: Record<Sim, { key: string; patch: Params; lens?: string; chart?: string; beforeEffect?: string; atoms?: boolean }[]> = {
  crystal: [
    { key: 'bandsForm', patch: {}, lens: 'bands', atoms: true },
    { key: 'classes', patch: {}, chart: 'gaps' },
    { key: 'bond', patch: { material: 'Si', ND: 0, NA: 0, T: 400 }, lens: 'bands' },
    { key: 'dopants', patch: { material: 'Si', ND: 1e16, NA: 0 }, lens: 'bands' },
    { key: 'diffusionBox', patch: { light: 0.3, U: 0, lamp: 0.5 }, lens: 'densities', beforeEffect: 'K2.1' },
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
  for (const i of intro.filter((x) => !x.beforeEffect)) pushIntro(i)
  for (const e of effects) {
    for (const i of intro.filter((x) => x.beforeEffect === e.id)) pushIntro(i)
    const t = m.effects[`${sim}.${e.key}`]
    steps.push({ key: e.key, id: e.id, title: t?.title ?? e.key, text: t?.text ?? '', ref: e.ref, patch: e.patch as Params, before: e.before as Params | undefined, lens: e.lens, chart: e.chart })
  }
  return steps
}

// An icon is no text: in the low card it does not grow with the font.
const ICON_BUTTON = 'size-[min(2.25rem,36px)] short:size-[min(2rem,32px)]'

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
  showMeasurement,
}: {
  sim: Sim
  params: Params
  apply: (p: Params, lens?: string, chart?: string) => void
  constantsChanged: boolean
  constants: Constants
  initial: Params
  index: number
  setIndex: (i: number) => void
  edits: RefObject<number>
  compact?: boolean
  onClose?: () => void
  /** only while the measurement is not in view */
  showMeasurement?: () => void
}) {
  const steps = useMemo(() => guideSteps(sim), [sim])
  const dir = useRef<1 | -1>(1)
  const textRef = useRef<HTMLDivElement>(null)
  const current = useRef<Params>(params)
  useEffect(() => {
    current.current = params
  }, [params])
  const step = steps[Math.min(index, steps.length - 1)]
  const raf = useRef(0)
  const timeout = useRef(0)
  const cancel = () => {
    cancelAnimationFrame(raf.current)
    window.clearTimeout(timeout.current)
  }
  useEffect(() => cancel, [])
  const seen = useRef(0)
  const target = useRef<Params | null>(null)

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
          // A material sets the scale of the voltage sliders: when it changes on the way, the value itself
          // glides, or it would jump with the scale.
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
    const end = { ...initial, ...next.patch }
    target.current = end
    const before = next.before ? { ...initial, ...next.before } : null
    apply({}, next.lens, next.chart)
    if (next.key === 'thoughtExperiment') window.dispatchEvent(new Event('bandkante:intro'))
    if (before) {
      glide(current.current, before, () => {
        timeout.current = window.setTimeout(() => {
          if (edits.current === seen.current) apply(end)
        }, 900)
      })
    } else glide(current.current, end)
  }

  // The measurement may take the place of the guide, which ends a glide halfway: so finish it first.
  const openChart = () => {
    cancel()
    apply(edits.current === seen.current ? (target.current ?? {}) : {}, undefined, step.chart)
    target.current = null
    showMeasurement?.()
  }
  const chartButton = !!step.chart && !!showMeasurement

  useLayoutEffect(() => {
    if (textRef.current) slideIn(textRef.current, dir.current)
  }, [index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      // Sliders and handles ignore Alt+arrow, so it works there, too.
      if (t?.closest('input, textarea')) return
      if (!e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
      // Alt+Left is "back" in the browser.
      e.preventDefault()
      go(index + (e.key === 'ArrowRight' ? 1 : -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={compact ? 'flex min-h-0 flex-1 flex-col gap-2' : 'flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden pb-4'}>
      {/* On a low bench the text needs these lines; the header shows the same warning. */}
      {constantsChanged && <p className="text-xs text-warning short:hidden [@container(height<28.75rem)]:hidden">{m.constantsInGuide}</p>}
      <div className={cn('flex shrink-0 items-center justify-between gap-2', compact && '@container')}>
        {/* With a large font on a phone the buttons come first. */}
        <span className={cn('font-mono text-xs text-muted-foreground', compact && '@max-[15.5rem]:hidden short:whitespace-nowrap short:@max-[30rem]:hidden', compact && chartButton && '@max-[18rem]:hidden')}>
          <span className={cn(compact && chartButton && '@max-[23.5rem]:hidden')}>{m.guideStep(index + 1, steps.length)}</span>
          {compact && chartButton && <span className="hidden @max-[23.5rem]:inline">{`${index + 1}/${steps.length}`}</span>}
        </span>
        {compact && (
          <span aria-hidden className="mr-auto hidden min-w-0 pl-2 font-semibold text-balance short:block short:leading-4">
            <Sub text={step.title} />
            {step.id && <span className="font-mono text-xs font-normal text-muted-foreground"> {step.id}</span>}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {compact && chartButton && (
            <Button variant="outline" size="icon" className={cn(ICON_BUTTON, '@max-[11.5rem]:hidden')} aria-label={m.guideShowChart} onClick={openChart}>
              <ChartLine />
            </Button>
          )}
          {compact && (
            <Button variant="outline" size="sm" className="h-9 px-[min(0.625rem,10px)] short:h-8" onClick={() => go(index)}>
              {m.guideApply}
            </Button>
          )}
          {onClose && (
            <Button variant="ghost" size="icon" className={ICON_BUTTON} aria-label={m.close} onClick={onClose}>
              <X />
            </Button>
          )}
          <Button variant="outline" size="icon" className={ICON_BUTTON} aria-label={m.guidePrevious} disabled={index === 0} onClick={() => go(index - 1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon" className={ICON_BUTTON} aria-label={m.guideNext} disabled={index === steps.length - 1} onClick={() => go(index + 1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div ref={textRef} className={compact ? 'relative flex max-h-28 min-h-0 flex-col gap-1 overflow-x-hidden overflow-y-auto text-sm compact:max-h-40 short:max-h-10 short:[@container(height<10.25rem)]:sr-only' : 'flex flex-col gap-2'} aria-live="polite">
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
        {step.atoms && compact && (
          <div className="short:[@container(height<10.25rem)]:hidden">
            <AtomBands small />
          </div>
        )}
      </div>
      {!compact && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => go(index)}>
            {m.guideApply}
          </Button>
          {chartButton && (
            <Button variant="outline" onClick={openChart}>
              <ChartLine data-icon="inline-start" />
              {m.guideShowChart}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// p. 24–25
function AtomBands({ small = false }: { small?: boolean }) {
  const [distance, setDistance] = useState(0.15)
  const W = 260
  const H = small ? 90 : 150
  const spread = (1 - distance) ** 2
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
          value={distance}
          display={`${Math.round(distance * 100)} %`}
          label={m.guideAtomDistance}
          min={0}
          max={1}
          unit="%"
          toInternal={(x) => x / 100}
          fromInternal={(x) => x * 100}
          onChange={setDistance}
        />
      </div>
      <Track pos={distance} onChange={setDistance} label={m.guideAtomDistance} valueText={`${Math.round(distance * 100)} %`} />
    </div>
  )
}
