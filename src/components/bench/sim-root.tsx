import { ChevronDown, Link2, RotateCcw, Wrench } from 'lucide-react'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react'

import { Sub } from '@/components/sub'
import { Badge, ChannelTile, LampControl, LifetimeTile, MaterialTile, ParamSlider, Source, Thermometer, Tile, TimeBar, type SetParam } from '@/components/bench/controls'
import { BenchContext, Computed, fmtQ, ValueField, type BenchValues } from '@/components/bench/fields'
import { createPortal } from 'react-dom'
import { ShadowControl } from '@/components/bench/shadows'
import { freeSpot, type Box } from '@/components/bench/free-spot'
import { CanvasBox, useCanvas } from '@/components/bench/stage'
import { pickTimeRow, type TimeRow } from '@/components/bench/time-row'
import { Fit } from '@/components/fit'
import { Popup, PopupItem } from '@/components/ohmtools/popup'
import { ViewControls } from '@/components/ohmtools/views'
import { Tex } from '@/components/tex'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { drawThought } from '@/lib/draw/device'
import { load, save } from '@/lib/storage'
import { m } from '@/i18n'
import type { Constants, Material } from '@/lib/constants'
import { formatNumber, formatTrim, formatWithUnits } from '@/lib/format'
import { uToX, xToU, type Frame } from '@/lib/frame'
import { draggedPos, GUTTER, spread, timeWidths, type TimeLevel } from '@/lib/layout'
import { reanchor, layout as layoutDots, mostDots, settling, type Anchored } from '@/lib/particles'
import { fieldUnit, onTrack, spec } from '@/lib/params'
import { storedClient } from '@/lib/compute'
import { Clock, makeProcess, shownFrame, shownScalar, nextStart, type Process } from '@/lib/process'
import type { TransientStart } from '@/lib/transient'
import { QUANTITIES } from '@/lib/quantities'
import type { Detected } from '@/lib/sims/common'
import { glowStrength, type JunctionState } from '@/lib/sims/junction'
import { nextSlow, type Tempo } from '@/lib/tempo'
import { useMedia, useStep, SHORT_QUERY } from '@/lib/ohmtools/steps'
import { cn } from '@/lib/utils'
import { shadowCanvasColor, shadowConstants, type Shadow } from '@/lib/shadows'
import { JUNCTION_AT, WELL } from '@/lib/view'
import { allowed } from '@/lib/limits'
import type { Sim } from '@/lib/sims'
import { badgeFormula, type MarkSpec, type Params, type ShownShadow, type SimUI } from '@/sims/types'

export type SimRuntime = {
  sim: Sim
  state: unknown
  detected: Detected
  values: Record<string, number>
  frame: Frame
  shadows: readonly ShownShadow[]
  processActive: boolean
  storage: boolean
  transient: { times: Float64Array; j: Float64Array; t: number; ts: number } | null
}

type Props = {
  ui: SimUI<unknown>
  params: Params
  setParams: SetParam
  constants: Constants
  lens: string
  setLens: (l: string) => void
  tempo: Tempo
  setTempo: (t: Partial<Tempo>) => void
  resetTempo: () => void
  tempoDefault: boolean
  onCopyLink: () => void
  onReset: () => void
  openConstant: (key: string) => void
  timeSlot?: HTMLElement | null
  timeLevel?: Exclude<TimeLevel, 3>
  shadows: readonly Shadow[]
  setShadows: (list: Shadow[]) => void
  applyShadow: (s: Shadow) => void
  guide?: ReactNode
  // Called while rendering: reported up in an effect, every change would render twice, up to
  // "Maximum update depth" while the guide glides.
  panels: (r: SimRuntime) => ReactNode
}

const scaleEnds = (a: number, b: number) => [`−${formatTrim(a)} V`, '0', `+${formatTrim(b)} V`]
const flipTicks = (t: string[], sign: number) => (sign < 0 ? t.map((s) => (s[0] === '−' ? `+${s.slice(1)}` : s[0] === '+' ? `−${s.slice(1)}` : s)) : t)
const sourceTicks = (sim: Sim, key: string, p: Params, c: Constants): string[] => {
  const sp = spec(sim, key)
  const mat = p.material as Material | undefined
  return scaleEnds(-sp.fromPos(0, c, mat), sp.fromPos(1, c, mat))
}

const INTRO_DURATION = 3.6
const NO_JOB = 0
// With reduced motion the clock rests at the end: the current over time shows only while one steps.
const showsTransient = (p: Process, t: number, reduce: boolean) => p.transient !== null && t < p.duration * (reduce ? 1 : 1.5)

export function SimRoot(props: Props) {
  const { ui, params, setParams, constants, lens } = props
  const sim = ui.sim
  const reduce = useReducedMotion()
  const step = useStep()
  const narrow = step === 'narrow'
  const short = useMedia(SHORT_QUERY)
  const wideLayout = step === 'wide' && !short

  const state = useMemo(() => ui.evaluate(params, constants), [ui, params, constants])
  const detected = useMemo(() => ui.detect(state, constants), [ui, state, constants])
  const target = useMemo(() => ui.frame(state), [ui, state])
  const plan = useMemo(() => ui.plan(state, target), [ui, state, target])
  const values = useMemo(() => ui.values(state, constants), [ui, state, constants])
  const tauMain = ui.tauMain(state)

  const clock = useRef(new Clock()).current
  const proc = useRef<Process>(makeProcess(target, target, 0))
  const prev = useRef<{ state: unknown; params: Params } | null>(null)
  const anchored = useRef<Anchored>(reanchor(null, plan, 0))
  const settled = useRef({ state, params, constants })
  const pendingJob = useRef(NO_JOB)
  const pendingStart = useRef<TransientStart | undefined>(undefined)
  const alive = useRef(true)
  const [processActive, setProcessActive] = useState(false)
  const tempoRef = useRef(props.tempo)
  tempoRef.current = props.tempo

  useEffect(() => {
    const p = prev.current
    if (p && p.state === state) return
    prev.current = { state, params }
    anchored.current = reanchor(anchored.current, plan, clock.phase, reduce)
    if (!p) return
    const before = proc.current
    const tBefore = clock.t
    const running = clock.t < proc.current.duration
    const shown = shownFrame(proc.current, clock.t)
    const crossfade = ui.newDevice(p.params, params)
    // The longer main time of before and after, or a change into a state with a short one would jump.
    const tau = crossfade ? 0 : Math.max(tauMain, ui.tauMain(p.state))
    let slow = tempoRef.current.slow
    const tauAuto = crossfade ? tauMain : tau
    if (tempoRef.current.auto && tauAuto > 0) {
      const next = nextSlow(slow, tauAuto, running)
      if (next !== slow) {
        slow = next
        props.setTempo({ slow: next })
      }
    }
    // Until the worker answers the picture stands still: the solution also sets the junction voltage.
    const stored = crossfade ? undefined : ui.stored
    const needs = !!stored && stored.needed(settled.current.state, state)
    proc.current = crossfade
      ? makeProcess(shown, target, 0.4 / slow, { crossfade: true })
      : needs
        ? makeProcess(shown, shown, 0)
        : makeProcess(shown, target, Math.max(tau, 1e-30))
    if (crossfade) proc.current.duration = 0.5 / slow
    clock.restart()
    if (reduce || slow === 1) clock.finish(proc.current.duration)
    if (needs && stored) {
      // It begins at the picture shown, or densities and bands would jump. While a job is waiting (for
      // p.state), the picture stands where that job was to begin.
      const waiting = pendingJob.current !== NO_JOB
      const regions = stored.regions(state)
      const start = nextStart(before, tBefore, stored.regions(waiting ? p.state : settled.current.state), regions, waiting ? { start: pendingStart.current } : undefined, settled.current.constants === constants)
      pendingStart.current = start
      const to = { state, params, constants }
      const id = storedClient.request({ sim, from: settled.current.params, to: params, constants, start }, (tr) => {
        if (!alive.current || pendingJob.current !== id) return
        pendingJob.current = NO_JOB
        pendingStart.current = undefined
        settled.current = to
        const now = shownFrame(proc.current, clock.t)
        proc.current = tr ? makeProcess(now, target, Math.max(tau, 1e-30), { transient: tr, regions }) : makeProcess(now, target, Math.max(tau, 1e-30))
        clock.restart()
        if (reduce || tempoRef.current.slow === 1) clock.finish(proc.current.duration)
      })
      pendingJob.current = id
    } else {
      pendingJob.current = NO_JOB
      pendingStart.current = undefined
      settled.current = { state, params, constants }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const shadows = useMemo<ShownShadow[]>(
    () =>
      props.shadows.map((sh) => {
        const c = shadowConstants(sh)
        const st = ui.evaluate(sh.params, c)
        return { id: sh.id, params: sh.params, constants: c, color: sh.color, state: st, frame: ui.frame(st) }
      }),
    [props.shadows, ui],
  )

  const [readhead, setReadhead] = useState<number | null>(null)
  const [hoverU, setHoverU] = useState<number | null>(null)
  const readU = sim === 'mosfet' ? WELL + (1 - 2 * WELL) * (params.cut as number) : readhead
  const showU = sim === 'mosfet' ? readU : (hoverU ?? readhead)

  const introSeconds = useRef<number | null>(null)
  useEffect(() => {
    if (sim !== 'junction' || reduce) return
    const start = () => (introSeconds.current = 0)
    if (!load('intro', false, (v): v is boolean => typeof v === 'boolean')) {
      start()
      save('intro', true)
    }
    window.addEventListener('bandkante:intro', start)
    return () => window.removeEventListener('bandkante:intro', start)
  }, [sim, reduce])
  const device = useCanvas((ctx, W, H, pal) => {
    // Steps back may go below 0, so that n back and n forward give the same picture.
    if (introSeconds.current !== null) {
      const t = Math.max(0, introSeconds.current) / INTRO_DURATION
      if (t < 1 && !params.metal) {
        drawThought(ctx, pal, W, H, t, JUNCTION_AT, target.zones[1])
        return
      }
    }
    const fr = shownFrame(proc.current, clock.t)
    const k = proc.current.crossfade && clock.t < proc.current.duration ? Math.min(1, Math.max(0, clock.t / proc.current.duration)) : 1
    const { dots, flashes } = layoutDots(anchored.current, clock.phase, fr.zones)
    ui.drawDevice({ ctx, pal, W, H, frame: fr, dots, flashes, readhead: sim === 'mosfet' ? null : readU, fade: 0.25 + 0.75 * k, nameBottom: effectName.current ? effectName.current.offsetTop + effectName.current.offsetHeight : 0 }, state, params)
    lastDots.current = dots
  })
  const effectName = useRef<HTMLSpanElement>(null)
  const lastDots = useRef<ReturnType<typeof layoutDots>['dots']>([])
  const lensCanvas = useCanvas((ctx, W, H, pal) => {
    const fr = shownFrame(proc.current, clock.t)
    ui.drawLens({ ctx, pal, W, H, lens, frame: fr, shadows: shadows.map((sh) => ({ frame: sh.frame, state: sh.state, color: shadowCanvasColor(pal, sh.color) })), dots: lastDots.current, readhead: readU }, state)
  })
  const wireRef = useRef<SVGSVGElement>(null)

  const [, setTick] = useState(0)
  useEffect(() => {
    let raf = 0
    let last = 0
    let lastUi = 0
    // Offsets as a function of the particle clock: summed up, they would drift when stepping back and
    // forth. A new process sets a new anchor.
    const wires = new Map<string, { phase0: number; off0: number; v: number }>()
    let wireProc: Process | null = null
    let lastPhase = clock.phase
    let shownT = NaN
    let shownProc: Process | null = null
    let moreBefore = false
    let uiProc: Process | null = null
    let uiDone = true
    let shownSvg: SVGSVGElement | null = null
    const frame = (ts: number) => {
      const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0
      last = ts
      const tp = tempoRef.current
      clock.advance(dt, tp.slow, tp.particles, reduce, proc.current.duration)
      // In the pause it can still be stepped back.
      if (introSeconds.current !== null && !clock.paused) {
        introSeconds.current += dt
        if (introSeconds.current > INTRO_DURATION) introSeconds.current = null
      }
      const tShown = Math.min(clock.t, proc.current.duration)
      const moved = tShown !== shownT || clock.phase !== lastPhase || proc.current !== shownProc || introSeconds.current !== null
      shownT = tShown
      shownProc = proc.current
      if (moved) {
        device.paint()
        lensCanvas.paint()
      }
      const svg = wireRef.current
      lastPhase = clock.phase
      // Another window width draws the wires anew, also when nothing moves.
      if (svg && (moved || svg !== shownSvg)) {
        shownSvg = svg
        const p = proc.current
        const mainKey = ui.badges[ui.badges.length - 1]?.scalar ?? 'j'
        const keyOf = (which: string) => (which === 'main' ? mainKey : which)
        const velocity = (jj: number) => {
          const a = Math.abs(jj)
          return a > 1e-12 ? -Math.sign(jj) * (6 + 14 * Math.min(1, Math.log10(a / 1e-12) / 13)) : 0
        }
        const fresh = p !== wireProc
        wireProc = p
        for (const el of svg.querySelectorAll<SVGPathElement>('[data-flow]')) {
          const which = el.dataset.flow as string
          const jj = shownScalar(p, keyOf(which), clock.t)
          el.style.opacity = which !== 'none' && Math.abs(jj) > 1e-12 ? '1' : '0'
          let w = wires.get(which)
          if (!w || fresh) {
            const off0 = w ? (w.off0 + w.v * (clock.phase - w.phase0)) % 24 : 0
            w = { phase0: clock.phase, off0, v: velocity(shownScalar(p, keyOf(which), Math.max(p.duration, 0))) }
            wires.set(which, w)
          }
          el.style.strokeDashoffset = String((w.off0 + w.v * (clock.phase - w.phase0)) % 24)
        }
      }
      const active = clock.t < proc.current.duration
      // Renders on until the number of dots settles too: the lens says what one stands for.
      const more = showsTransient(proc.current, clock.t, reduce) || settling(anchored.current, clock.phase)
      if (ts - lastUi > 100) {
        lastUi = ts
        setProcessActive(active && !clock.paused)
        // A new process and its end render once each, also in the pause (the solution comes from the worker)
        // and when it is over at once (reduced motion, real time), or the badges would show the state before.
        if (((active || more || moreBefore) && !clock.paused) || proc.current !== uiProc || active === uiDone) setTick((x) => x + 1)
        moreBefore = more
        uiProc = proc.current
        uiDone = !active
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [clock, device, lensCanvas, reduce, ui])

  useEffect(() => {
    device.paint()
    lensCanvas.paint()
  })

  // Sliders are not left out: they only use arrows, Page Up and Down, Home and End, and mostly hold
  // the focus.
  const stepBy = useCallback(
    (dir: 1 | -1) => {
      const tp = tempoRef.current
      clock.step(dir, tp.step, tp.slow, tp.particles, reduce)
      if (introSeconds.current !== null) introSeconds.current += dir * tp.step
      setTick((x) => x + 1)
    },
    [clock, reduce],
  )
  const togglePause = useCallback(() => {
    clock.setPaused(!clock.paused)
    setTick((x) => x + 1)
  }, [clock])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || (t && t.closest('input, textarea, [contenteditable], [role="dialog"], [role="menu"]'))) return
      if (e.key === ' ') {
        // A handle is a <button> too but has no click: the space bar pauses there as on every slider.
        if (t?.closest('button:not([role="slider"])')) return
        e.preventDefault()
        if (!e.repeat) togglePause()
      } else if (e.key === ',') stepBy(-1)
      else if (e.key === '.') stepBy(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stepBy, togglePause])

  const frameNow = shownFrame(proc.current, clock.t)
  const storage =
    sim === 'junction' && !params.metal && proc.current.transient !== null && Number.isFinite(proc.current.transient.ts) && clock.t < proc.current.duration && (params.U as number) < 0
  const tr = proc.current.transient
  const trNow = tr && showsTransient(proc.current, clock.t, reduce) ? { times: tr.times, j: tr.j, t: clock.t, ts: tr.ts } : null
  const runtime: SimRuntime = { sim, state, detected, values, frame: target, shadows, processActive, storage, transient: trNow }

  const bench: BenchValues = {
    sim,
    values,
    constants,
    material: (params.material as string) ?? 'Si',
    openConstant: props.openConstant,
    mirrored: params.type === 'pnp' || params.type === 'pfet',
  }
  const marksFor = (k: string): MarkSpec[] => ui.marks(state, constants, k)
  const marksMemo = useMemo(() => {
    const out: Record<string, MarkSpec[]> = {}
    for (const k of ['U', 'T', 'UCE', 'UGS', 'UDS']) out[k] = []
    for (const s of ui.sources) out[s.key] = ui.marks(state, constants, s.key)
    out.T = ui.marks(state, constants, 'T')
    out.UGS = ui.marks(state, constants, 'UGS')
    const now = (state as { params: Params }).params
    const mat = now.material as Material | undefined
    for (const k of Object.keys(out)) out[k] = out[k].filter((mk) => onTrack(spec(sim, k), mk.at, constants, mat) && allowed(sim, { ...now, [k]: mk.at }, constants))
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, constants])
  void marksFor
  const sign = (state as { sign?: number }).sign ?? 1

  const caseKey = storage ? 'storage' : detected.case
  const caseTitle = m.effects[`${sim}.${caseKey}`]?.title ?? caseKey
  const realTime = clock.t < proc.current.duration && clock.t >= 0 ? clock.t : null

  const tiles = ui.tiles.map((t, i) => {
    switch (t.kind) {
      case 'material':
        return <MaterialTile key={i} sim={sim} params={params} setParams={setParams} />
      case 'lifetime':
        return <LifetimeTile key={i} sim={sim} params={params} setParams={setParams} constants={constants} />
      case 'channel':
        return <ChannelTile key={i} params={params} setParams={setParams} constants={constants} />
      case 'toggle': {
        const sp = spec(sim, t.key)
        const v = params[t.key] as string
        const choices = sp.choices ?? []
        const next = choices[(choices.indexOf(v) + 1) % choices.length]
        return <Tile key={i} value={t.text(v)} label={t.label()} onClick={() => setParams({ [t.key]: next }, { commit: true })} aria-label={`${t.label()}: ${t.text(v)}`} />
      }
    }
  })

  const linkButtons = (
    <div className="flex gap-1">
      <IconTip label={m.copyLink} onClick={props.onCopyLink}>
        <Link2 />
      </IconTip>
      <IconTip label={m.resetTip} onClick={props.onReset}>
        <RotateCcw />
      </IconTip>
    </div>
  )

  const phone = narrow || short
  const gateSource = phone && ui.head.some((h) => h.kind === 'gate')
  const head = ui.head.map((h, i) => {
    if (h.kind === 'gate' && gateSource) return null
    if (h.kind === 'lamp') return <LampControl key={i} sim={sim} params={params} setParams={setParams} constants={constants} />
    if (h.kind === 'gate')
      return (
        <div key={i} className="rounded-lg border border-ring px-3 py-1">
          <ParamSlider sim={sim} k="UGS" params={params} setParams={setParams} constants={constants} label={m.gateVoltage} marks={marksMemo.UGS} sign={sign} centered />
          <div aria-hidden className="flex justify-between font-mono text-[11px] leading-3 text-muted-foreground">
            {flipTicks(sourceTicks(sim, 'UGS', params, constants), sign).map((t, j) => (
              <span key={j}>{t}</span>
            ))}
          </div>
        </div>
      )
    const contact = sim === 'junction' && h.key === 'NA'
    return (
      <ParamSlider
        key={i}
        sim={sim}
        k={h.key}
        params={params}
        setParams={setParams}
        constants={constants}
        label={h.label()}
        swatch={h.swatch?.(params)}
        title={contact ? <ContactChoice params={params} setParams={setParams} /> : undefined}
        // Stays the same slider, so that the menu in its title keeps the focus.
        titleOnly={contact && (params.metal as boolean)}
      />
    )
  })

  const headCols = ui.head[1]?.kind === 'lamp' ? 'grid-cols-[1fr_0.7fr_1fr]' : 'grid-cols-3'

  const gateItem = { key: 'UGS', label: () => m.gateVoltage }
  const sourceList: readonly { key: string; at?: 'left' | 'right' | 'center'; label: () => string }[] = !gateSource
    ? ui.sources
    : narrow
      ? [gateItem, ...ui.sources]
      : [ui.sources[0], gateItem, ...ui.sources.slice(1)]
  const gateAt = sourceList.indexOf(gateItem)
  const sources = sourceList.map((s, i) => (
    <Source
      key={s.key}
      sim={sim}
      k={s.key}
      params={params}
      setParams={setParams}
      constants={constants}
      label={s.label()}
      plusRight={s.at === 'right'}
      marks={marksMemo[s.key] ?? []}
      sign={sign}
      ticks={phone ? [] : flipTicks(sourceTicks(sim, s.key, params, constants), sign)}
      className={cn(
        sourceList.length === 1 ? 'mx-auto w-full max-w-[420px]' : 'w-full max-w-[360px]',
        i === gateAt && 'mx-auto',
        phone && 'h-14',
        narrow && 'max-w-none gap-x-1 px-2',
        narrow && i === gateAt && 'col-span-2',
      )}
    />
  ))

  const badges = ui.badges.map((b) => {
    const v = shownScalar(proc.current, b.scalar, clock.t)
    return (
      <span key={b.scalar} className={cn('absolute top-0', b.at === 'left' && 'left-0', b.at === 'right' && 'right-0', b.at === 'base' && 'left-1/2 -translate-x-1/2', b.at === 'center' && 'left-1/2 -translate-x-1/2')}>
        <Badge prefix={b.prefix} quantity={b.quantity} formula={badgeFormula(b, params, state)} value={Number.isFinite(v) ? v : (values[b.scalar] ?? 0)} result={values[b.scalar]} />
      </span>
    )
  })

  const lensMenu = (
    <Popup
      kind="menu"
      title={m.lens}
      checks
      trigger={
        <Button variant="outline" size="sm" className="min-w-0 shrink gap-1 font-medium" aria-label={`${m.lens}: ${lensName(lens)}`}>
          <Fit texts={[lensName(lens), m.lensShort[lens] ?? lensName(lens)]} />
          <ChevronDown className="text-muted-foreground" />
        </Button>
      }
    >
      {ui.lenses.map((l) => (
        <PopupItem key={l} checked={l === lens} onSelect={() => props.setLens(l)}>
          {lensName(l)}
        </PopupItem>
      ))}
    </Popup>
  )
  const lensTabList = (
    <Tabs value={lens} onValueChange={(v) => props.setLens(v as string)} className="min-w-0">
      <TabsList aria-label={m.lens}>
        {ui.lenses.map((l) => (
          <TabsTrigger key={l} value={l}>
            {lensName(l)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
  const lensTabs = (
    <LensRow
      tabs={narrow || short ? null : lensTabList}
      measure={lensTabList}
      menu={lensMenu}
      hint={ui.lensHint(state, lens) ?? ''}
      shadow={<ShadowControl sim={sim} shadows={props.shadows} setShadows={props.setShadows} applyShadow={props.applyShadow} params={params} constants={constants} />}
    />
  )

  const dims = <Dimensions ui={ui} state={state} frame={frameNow} params={params} setParams={setParams} />

  const deviceBox = (
    <CanvasBox c={device} label={`${m.effect}: ${caseTitle}`} className="h-full">
      <DeviceOverlay
        ui={ui}
        params={params}
        setParams={setParams}
        frame={frameNow}
        readhead={readhead}
        setReadhead={setReadhead}
        setHover={setHoverU}
        caseTitle={caseTitle}
        nameRef={effectName}
        extra={<DeviceExtras ui={ui} state={state} frame={frameNow} fading={proc.current.crossfade && clock.t < proc.current.duration} />}
      />
    </CanvasBox>
  )

  const readout = showU !== null ? ui.readout(state, frameNow, showU, lens) : []
  const perDotText = (() => {
    if (lens !== 'densities') return []
    const best = (kind: 'e' | 'h') => {
      const most = mostDots(anchored.current, kind, clock.phase)
      if (!most) return null
      const { pop, count } = most
      const mid = (pop.u0 + pop.u1) / 2
      const field = kind === 'e' ? 'n' : 'p'
      const i = Math.round(mid * (frameNow.u.length - 1))
      return frameNow[field][i] / count
    }
    const e = best('e')
    const h = best('h')
    return [e && m.perDot(m.electronsPer, formatNumber(e)), h && m.perDot(m.holesPer, formatNumber(h))].filter((t): t is string => !!t)
  })()
  // MOSFET: the cut is the readhead, so its values always show. No place in the lens stays free for them
  // (the bands move with U_GS, the pFET mirrors them): they stand below it.
  const cutReadout = sim === 'mosfet' && readout.length > 0
  const readoutTexts = readout.map((r) => `${r.q} = ${readValue(r.q, r.v)}`)
  const perDotParts = perDotText.map((t) => (
    <span key={t} className="whitespace-nowrap">
      {t}
    </span>
  ))
  const below = 'shrink-0 font-mono text-xs leading-4 text-muted-foreground [@container(height<7.5rem)]:hidden'
  const lensBox = (
    <div className="flex h-full min-h-0 flex-col gap-1 [container-type:size]">
    <CanvasBox c={lensCanvas} label={`${m.lens}: ${lensName(lens)}`} className="flex-1 rounded-lg border bg-card">
      {/* In the lens only where both fit into one line beside the axis title: two lines would cover L_n. */}
      {perDotText.length > 0 && (
        <span className="pointer-events-none absolute bottom-1 left-2 hidden max-w-[calc(100%-4.25rem)] gap-x-3 rounded-sm bg-card/80 px-1 font-mono text-[11px] text-muted-foreground @min-[32.5rem]:flex">
          {perDotParts}
        </span>
      )}
      {showU !== null && readout.length > 0 && !cutReadout && (
        <div
          className="pointer-events-none absolute top-7 w-max rounded-sm border bg-background px-2 py-0.5 font-mono text-xs"
          style={
            showU > 0.5
              ? { right: `calc(${(1 - showU) * 100}% + 8px)`, maxWidth: `calc(${showU * 100}% - 16px)` }
              : { left: `calc(${showU * 100}% + 8px)`, maxWidth: `calc(${(1 - showU) * 100}% - 16px)` }
          }
        >
          <Sub text={readoutTexts.join(' · ')} />
        </div>
      )}
    </CanvasBox>
    {cutReadout && (
      <p className={below}>
        {/* inline-block: a value stays in one line with its symbol unless it is wider than the line. */}
        {readoutTexts.map((t, i) => (
          <Fragment key={readout[i].q}>
            {i > 0 && ' '}
            <span className="inline-block">
              <Sub text={i < readoutTexts.length - 1 ? `${t}\u00a0·` : t} />
            </span>
          </Fragment>
        ))}
      </p>
    )}
    {perDotText.length > 0 && <p className={cn(below, 'flex flex-wrap gap-x-3 @min-[32.5rem]:hidden')}>{perDotParts}</p>}
    </div>
  )

  const manyBadges = ui.badges.length > 2
  const setupContent = short ? (
    <div className="grid grid-cols-2 gap-4">
      <div className="flex flex-col gap-4">
        <Thermometer sim={sim} params={params} setParams={setParams} marks={marksMemo.T} horizontal />
        <div className="grid grid-cols-2 gap-2">{tiles}</div>
        {linkButtons}
      </div>
      <div className="flex flex-col gap-4">{head}</div>
    </div>
  ) : (
    <div className="flex flex-col gap-4">
      <Thermometer sim={sim} params={params} setParams={setParams} marks={marksMemo.T} horizontal />
      <div className="grid grid-cols-2 gap-2">{tiles}</div>
      {head}
      {linkButtons}
    </div>
  )
  const [timeRowEl, setTimeRowEl] = useState<HTMLDivElement | null>(null)
  const timeRowFit = useTimeRow(timeRowEl)
  const setupButton = (
    <Popup
      kind="popover"
      title={m.setup}
      align="start"
      side="bottom"
      className={short ? 'w-[min(44rem,calc(100vw-2rem))]' : 'compact:w-[min(26rem,calc(100vw-2rem))]'}
      trigger={
        <Button variant="outline" size="sm" className="relative shrink-0 gap-1.5 font-medium" aria-label={m.setup}>
          <Wrench aria-hidden />
          {/* Out of the way it can still be measured. */}
          <span data-setup-name className={cn('flex items-center gap-1.5', timeRowFit.tight && 'invisible absolute')}>
            {m.setup}
            <ChevronDown aria-hidden className="text-muted-foreground" />
          </span>
        </Button>
      }
    >
      {setupContent}
    </Popup>
  )
  const inHeader = (wideLayout || short) && !!props.timeSlot
  const onTop = step === 'compact' && !short
  const besideSetup = short && !inHeader
  const timeBar = (
    <TimeBar
      paused={clock.paused}
      onPause={togglePause}
      onStep={stepBy}
      tempo={props.tempo}
      setTempo={props.setTempo}
      resetTempo={props.resetTempo}
      isDefault={props.tempoDefault}
      realTime={realTime}
      tauMain={tauMain}
      place={inHeader || besideSetup ? 'header' : onTop ? 'top' : narrow ? 'phone' : 'bench'}
      level={inHeader ? (props.timeLevel ?? 0) : narrow || besideSetup || onTop ? timeRowFit.level : 0}
    />
  )
  const topRow = narrow && (
    <div ref={setTimeRowEl} className="flex shrink-0 items-center justify-between gap-1">
      {setupButton}
      {timeBar}
    </div>
  )
  // A wide window, until App has set the slot in the header.
  const inBench = !inHeader && !onTop && !narrow && !short
  const timeRow = narrow ? (
    <div className={cn('flex flex-wrap items-center gap-1 [&_*]:text-[11px]', ui.badges.length === 1 ? 'justify-end' : 'justify-between')}>
      {ui.badges.map((b) => {
        const v = shownScalar(proc.current, b.scalar, clock.t)
        return <Badge key={b.scalar} prefix={b.prefix} quantity={b.quantity} formula={badgeFormula(b, params, state)} value={Number.isFinite(v) ? v : (values[b.scalar] ?? 0)} result={values[b.scalar]} />
      })}
    </div>
  ) : (
    <div className={cn('relative', !inBench ? 'h-6' : manyBadges ? 'h-[68px]' : 'h-9')}>
      {badges}
      {inBench && <div className={cn('absolute left-1/2 -translate-x-1/2', manyBadges ? 'top-8' : 'top-0')}>{timeBar}</div>}
    </div>
  )

  // On the phone the height of the bench decides what yields, not that of the window: the bar at the bottom
  // is higher for the MOSFET. First the dimensions, then with the guide's card the lens (landscape: the badges).
  const guideCard = narrow && !!props.guide
  const yields = benchYields(wideLayout ? 'wide' : onTop ? (props.guide ? 'compactGuide' : 'compact') : null)
  const lensYields = narrow ? (guideCard ? '[@container(height<21.25rem)]:hidden' : '[@container(height<9rem)]:hidden') : yields.lens

  return (
    <BenchContext value={bench}>
      {wideLayout ? (
        <div className={cn('flex min-h-0 flex-1 gap-2 overflow-hidden pt-4 pb-3', GUTTER)}>
          <aside aria-label={m.environment} className="flex w-[max(84px,5.125rem)] shrink-0 flex-col items-center gap-2 [container-type:size]">
            <Thermometer sim={sim} params={params} setParams={setParams} marks={marksMemo.T} yields={yields} />
            <div className="mt-4 flex w-full flex-col gap-2">{tiles}</div>
            <div className="mt-auto pt-2">{linkButtons}</div>
          </aside>
          <section aria-label={m.simsLabel} className="relative mx-auto flex w-full max-w-[1500px] min-w-0 flex-1 flex-col gap-2 [container-type:size]">
            <Wires ui={ui} svgRef={wireRef} base={sim === 'bipolar' ? (frameNow.zones[2].u0 + frameNow.zones[2].u1) / 2 : 0.5} />
            <div className={cn('grid h-18 shrink-0 items-start gap-4 px-4', headCols)}>{head}</div>
            <div className="relative min-h-[96px] flex-[200] px-4">{deviceBox}</div>
            <div className={cn('h-9 shrink-0 px-4', yields.dims)}>{dims}</div>
            <div className={cn('shrink-0 px-4', lensYields)}>{lensTabs}</div>
            <div className={cn('min-h-[112px] flex-[250] px-4', lensYields)}>{lensBox}</div>
            <div className={cn('shrink-0 px-4', yields.badges)}>{timeRow}</div>
            <div className={cn('flex shrink-0 gap-4 px-4', ui.sources.length > 1 ? 'justify-between' : 'justify-center')}>{sources}</div>
          </section>
        </div>
      ) : (
        <div className={cn('flex min-h-0 flex-1 flex-col gap-2 overflow-hidden pt-3 pb-2 [container-type:size]', GUTTER)}>
          {topRow}
          {!narrow && !short && (
            <div ref={setTimeRowEl} className={cn('flex shrink-0 items-center gap-x-4 gap-y-2', timeRowFit.tight && 'flex-wrap')}>
              {/* Below its 11.5rem only when even the shortest time controls would not fit otherwise. */}
              <div className={cn('max-w-52 min-w-34 grow', timeRowFit.tight ? 'basis-34' : 'basis-[11.5rem]')}>
                <Thermometer sim={sim} params={params} setParams={setParams} marks={marksMemo.T} horizontal />
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {tiles}
                {linkButtons}
              </div>
              <div className={cn('ml-auto', timeRowFit.tight && 'flex basis-full justify-end')}>{timeBar}</div>
            </div>
          )}
          {!narrow && !short && <div className={cn('grid shrink-0 items-start gap-4', headCols)}>{head}</div>}
          {/* On the phone never below three lines of text: there the lens yields first. */}
          {props.guide && <div className={cn('flex shrink flex-col rounded-lg border bg-card p-3 short:min-h-0 short:px-3 short:py-1.5', guideCard ? 'min-h-30 [@container(height<13.75rem)]:min-h-[min(6rem,96px)] [@container(height<13.75rem)]:p-2' : 'min-h-18', yields.guide)}>{props.guide}</div>}

          {short ? (
            <div className="flex min-h-0 flex-1 gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div ref={besideSetup ? setTimeRowEl : undefined} className={cn('flex shrink-0 items-center justify-between gap-1', besideSetup && 'h-9')}>
                  {setupButton}
                  {besideSetup && timeBar}
                </div>
                <div className="relative min-h-0 flex-1">{deviceBox}</div>
                <div className={cn('h-8 shrink-0', props.guide ? '[@container(height<21rem)]:hidden' : '[@container(height<14rem)]:hidden')}>{dims}</div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {/* As high as the row beside it, so that device and lens begin at the same height. */}
                <div className={cn('flex shrink-0 items-center *:flex-1', besideSetup && 'h-9')}>{lensTabs}</div>
                <div className="min-h-0 flex-1">{lensBox}</div>
              </div>
            </div>
          ) : (
            <>
              {/* The pictures hold no more with a larger font: their heights do not grow with it. */}
              <div
                className={cn(
                  'relative',
                  narrow
                    ? cn(
                        'min-h-[min(3.25rem,52px)] shrink grow-0 basis-[min(10rem,160px)] [@media(height<700px)]:basis-[min(8rem,128px)]',
                        guideCard
                          ? '[@container(height<9rem)]:hidden [@container(height<13.75rem)]:min-h-[min(2.5rem,40px)]'
                          : cn('[@container(height<15.75rem)]:basis-14!', gateSource && '[@container(15.75rem<=height<23rem)]:basis-24!'),
                      )
                    : cn('min-h-[min(4.5rem,72px)] flex-[200]', yields.device),
                )}
              >
                {deviceBox}
              </div>
              <div className={cn('h-8 shrink-0', narrow && (guideCard ? '[@container(height<28.75rem)]:hidden' : '[@container(height<18.25rem)]:hidden'), yields.dims)}>{dims}</div>
              <div className={cn('shrink-0', lensYields)}>{lensTabs}</div>
              <div
                className={cn(
                  'min-h-[min(5rem,80px)] flex-[250] compact:min-h-[min(4.5rem,72px)]',
                  narrow && (guideCard ? '[@container(height<23.75rem)]:min-h-[min(4rem,64px)]' : '[@container(height<13.75rem)]:min-h-[min(2.5rem,40px)]'),
                  lensYields,
                )}
              >
                {lensBox}
              </div>
            </>
          )}
          {narrow ? (
            <ViewControls
              narrow={
                <div className="-order-1 flex flex-col gap-2">
                  {timeRow}
                  <div className={cn('grid gap-2', sourceList.length > 1 && 'grid-cols-2')}>{sources}</div>
                </div>
              }
            />
          ) : (
            <>
              <div className={cn('shrink-0', short && (props.guide ? '[@container(height<19rem)]:hidden' : '[@container(height<10.5rem)]:hidden'), yields.badges)}>{timeRow}</div>
              <div className={cn('flex shrink-0 gap-4', sourceList.length > 1 ? 'justify-between' : 'justify-center', short && !!props.guide && '[@container(height<15rem)]:hidden')}>{sources}</div>
            </>
          )}
        </div>
      )}
      {inHeader && props.timeSlot && createPortal(timeBar, props.timeSlot)}
      {props.panels(runtime)}
    </BenchContext>
  )
}

// The rows with text grow with the font, the pictures do not: the height all of it needs is a sum of rem and px, and with a
// 16px font a window always has it (but the lowest ones with the guide's card).
function benchYields(bench: 'wide' | 'compact' | 'compactGuide' | null): { dims?: string; badges?: string; lens?: string; device?: string; guide?: string; celsius?: string; bulb?: string } {
  switch (bench) {
    case 'wide':
      return {
        dims: '[@container(height<calc(18rem+208px))]:hidden',
        badges: '[@container(height<calc(15.25rem+208px))]:hidden',
        lens: '[@container(height<calc(13.25rem+208px))]:hidden',
        celsius: '[@container(height<calc(19.75rem+96px))]:hidden',
        bulb: '[@container(height<calc(18.25rem+72px))]:hidden',
      }
    case 'compact':
      return {
        dims: '[@container(height<calc(22rem+144px))]:hidden',
        badges: '[@container(height<calc(19.5rem+144px))]:hidden',
        lens: '[@container(height<calc(17.5rem+144px))]:hidden',
      }
    case 'compactGuide':
      return {
        dims: '[@container(height<calc(27rem+144px))]:hidden',
        badges: '[@container(height<calc(24.5rem+144px))]:hidden',
        lens: '[@container(height<calc(22.5rem+144px))]:hidden',
        device: '[@container(height<calc(19.25rem+72px))]:min-h-[56px]',
        guide: '[@container(height<calc(19.25rem+72px))]:min-h-[72px] [@container(height<calc(19.25rem+72px))]:p-2',
      }
    default:
      return {}
  }
}

// What flexes or gives way counts with the width it would have: with the one it has, the measurement would
// depend on its own result.
function useTimeRow(row: HTMLElement | null): TimeRow {
  const [fit, setFit] = useState<TimeRow>({ level: 0, tight: false })
  useLayoutEffect(() => {
    if (!row) return
    const measure = () => {
      const widths = timeWidths()
      if (!widths) return
      const px = (el: Element, size: 'columnGap' | 'flexBasis' | 'minWidth') => parseFloat(getComputedStyle(el)[size]) || 0
      const others = Array.from(row.children).filter((el) => !el.querySelector('[data-time-speed]'))
      const name = row.querySelector<HTMLElement>('[data-setup-name]')
      const nameWidth = name ? name.offsetWidth + px(name.parentElement as Element, 'columnGap') : 0
      const nameGone = name && getComputedStyle(name).position === 'absolute' ? nameWidth : 0
      const left = (size: 'flexBasis' | 'minWidth') => others.reduce((w, el) => w - (px(el, size) || el.getBoundingClientRect().width) - px(row, 'columnGap'), row.clientWidth - nameGone)
      const least = left('minWidth')
      const next = pickTimeRow(widths, { beside: left('flexBasis'), least, alone: name ? least + nameWidth : row.clientWidth })
      setFit((old) => (old.level === next.level && old.tight === next.tight ? old : next))
    }
    const ro = new ResizeObserver(measure)
    // The children too: another text in a tile changes its width, but not that of the row.
    for (const el of [row, ...Array.from(row.children)]) ro.observe(el)
    const speed = row.querySelector('[data-time-speed]')
    if (speed) ro.observe(speed)
    measure()
    return () => ro.disconnect()
  }, [row])
  return fit
}

function readValue(q: string, v: number): string {
  if (q === 'n' || q === 'p') return `${formatNumber(v)} cm⁻³`
  if (q === 'E') return formatWithUnits(v, QUANTITIES.E.units)
  if (q.startsWith('W_L')) return `${formatNumber(v)} eV`
  if (q === 'ϱ') return `${formatNumber(v)} A·s/cm³`
  if (q === 'ψ_s') return `${formatNumber(v)} V`
  if (q.startsWith('j_')) return formatWithUnits(v, QUANTITIES.j.units)
  return formatNumber(v)
}

export function lensName(l: string): string {
  switch (l) {
    case 'bands':
      return m.lensBands
    case 'field':
      return m.lensField
    case 'densities':
      return m.lensDensities
    case 'currents':
      return m.lensCurrents
    case 'cross':
      return m.lensCross
    default:
      return m.lensAlong
  }
}

function IconTip({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon" className="size-11 compact:size-10" aria-label={label} onClick={onClick} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function ContactChoice({ params, setParams }: { params: Params; setParams: SetParam }) {
  const metal = params.metal as boolean
  return (
    <Popup
      kind="menu"
      title={m.contactChoose}
      checks
      trigger={
        <button type="button" className="-mx-1 flex h-6 min-w-0 items-center gap-1 rounded-md px-1 text-left font-medium whitespace-nowrap hover:bg-accent">
          <Fit texts={[metal ? m.metal : m.pRegion]} label={metal ? m.metal : m.pRegion} />
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      }
    >
      <PopupItemsContact metal={metal} setParams={setParams} />
    </Popup>
  )
}

function PopupItemsContact({ metal, setParams }: { metal: boolean; setParams: SetParam }) {
  return (
    <>
      <PopupItem checked={!metal} onSelect={() => setParams({ metal: false }, { commit: true })}>
        {m.pRegion}
      </PopupItem>
      <PopupItem checked={metal} onSelect={() => setParams({ metal: true }, { commit: true })}>
        {m.metal}
      </PopupItem>
    </>
  )
}

// The tabs are measured as an invisible copy in a box without size, so nothing scrolls or sticks out.
function LensRow({ tabs, measure, menu, hint, shadow }: { tabs: ReactNode | null; measure: ReactNode; menu: ReactNode; hint: string; shadow: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(true)
  const wantTabs = tabs !== null
  useLayoutEffect(() => {
    const r = row.current
    const p = probe.current
    const sd = side.current
    if (!r || !p || !sd) return
    const check = () => {
      const gap = parseFloat(getComputedStyle(r).columnGap) || 0
      setFits(p.offsetWidth + gap + sd.offsetWidth <= r.clientWidth)
    }
    const ro = new ResizeObserver(check)
    for (const el of [r, p, sd]) ro.observe(el)
    check()
    return () => ro.disconnect()
  }, [wantTabs])
  const showTabs = wantTabs && fits
  return (
    <div ref={row} className="relative flex min-w-0 items-center gap-3 short:max-[600px]:gap-1">
      {tabs !== null && (
        <div aria-hidden inert className="pointer-events-none invisible absolute top-0 left-0 size-0 overflow-hidden">
          <div ref={probe} className="w-max">
            {measure}
          </div>
        </div>
      )}
      {showTabs ? tabs : menu}
      <Fit texts={[hint]} className="hidden flex-1 justify-items-end font-mono text-xs text-muted-foreground compact:grid" />
      <div ref={side} className="ml-auto flex shrink-0 compact:ml-0">
        {shadow}
      </div>
    </div>
  )
}

function Dimensions({ ui, state, frame, params, setParams }: { ui: SimUI<unknown>; state: unknown; frame: Frame; params: Params; setParams: SetParam }) {
  const z = frame.zones
  const items: { u0: number; u1: number; node: ReactNode; strong?: boolean }[] = []
  const len = (a: number) => formatWithUnits(a, QUANTITIES.w.units)
  const field = (k: string, tex?: string, texClass?: string) => {
    const sp = spec(ui.sim, k)
    const fu = fieldUnit(sp)
    const v = params[k] as number
    const f = (
      <ValueField
        value={v}
        display={len(v)}
        label={m.quantityNames[k] ?? k}
        min={sp.min}
        max={sp.max}
        unit={fu.unit}
        toInternal={(x) => x * fu.factor}
        fromInternal={(x) => x / fu.factor}
        onChange={(x) => setParams({ [k]: x }, { commit: true })}
        className="text-foreground"
      />
    )
    if (!tex) return f
    return (
      <span className="flex items-center gap-1.5">
        <span className={texClass}>
          <Tex math={tex} />
        </span>
        {f}
      </span>
    )
  }
  if (ui.sim === 'junction') {
    const s = state as { w: number; reach: boolean; params: { metal: boolean } }
    if (!s.params.metal) items.push({ u0: z[0].u0, u1: z[0].u1, node: field('Wp') })
    items.push({ u0: z[1].u0, u1: z[1].u1, strong: true, node: <Computed formula={s.reach ? 'wReach' : s.params.metal ? 'wS' : 'w'} quantity="w" value={frame.scalars.w} result={s.w}><Tex math="w" /> = {len(frame.scalars.w)}</Computed> })
    items.push({ u0: z[2].u0, u1: z[2].u1, node: field('Wn') })
  } else if (ui.sim === 'bipolar') {
    const s = state as { wB: number }
    items.push({ u0: z[0].u0, u1: z[1].u1, node: field('WE') })
    items.push({
      u0: z[2].u0,
      u1: Math.max(z[2].u1, z[2].u0 + 0.06),
      strong: true,
      node: (
        <span className="flex items-center gap-2">
          {field('WB', 'W_B', '@max-[22rem]:hidden')}
          <span className="@max-lg:hidden">
            <Computed formula="wB" quantity="wB" value={frame.scalars.wB} result={s.wB}><Tex math="w_B" /> = {len(frame.scalars.wB)}</Computed>
          </span>
        </span>
      ),
    })
    items.push({ u0: z[3].u1, u1: z[4].u1, node: field('WC') })
  } else if (ui.sim === 'crystal') {
    items.push({ u0: 0, u1: 1, node: field('length', 'l') })
  } else {
    items.push({ u0: WELL, u1: 1 - WELL, node: field('L', 'L') })
  }
  const row = useRef<HTMLDivElement>(null)
  const place = () => {
    const el = row.current
    if (!el) return
    const left = el.getBoundingClientRect().left
    const nodes = Array.from(el.children, (sp) => sp.firstElementChild as HTMLElement)
    const widths = nodes.map((n) => n.getBoundingClientRect().width)
    // From the region, not from where the value already stands, or it would creep.
    const home = Array.from(el.children, (sp, i) => {
      const r = sp.getBoundingClientRect()
      return r.left - left + (r.width - widths[i]) / 2
    })
    spread(home, widths, el.clientWidth, 4).forEach((x, i) => {
      nodes[i].style.left = Math.abs(x - home[i]) < 0.5 ? '' : `${x - home[i]}px`
    })
  }
  useLayoutEffect(place)
  // Widths also change without a render here: the window, the font, an opened field.
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const ro = new ResizeObserver(place)
    ro.observe(el)
    for (const sp of Array.from(el.children)) ro.observe(sp.firstElementChild as HTMLElement)
    return () => ro.disconnect()
  }, [items.length])
  return (
    <div ref={row} className="@container relative h-full font-mono text-xs text-muted-foreground">
      {items.map((it, i) => (
        <span
          key={i}
          className={cn('pointer-events-none absolute top-1.5 flex justify-center border-t pt-1 whitespace-nowrap', it.strong ? 'border-foreground text-foreground' : 'border-ring')}
          style={{ left: `${it.u0 * 100}%`, width: `${(it.u1 - it.u0) * 100}%` }}
        >
          {/* Moved by `left`: a transform would put the box below the field behind the next row. */}
          <span className="pointer-events-auto relative flex shrink-0">{it.node}</span>
        </span>
      ))}
    </div>
  )
}

function DeviceOverlay({
  ui,
  params,
  setParams,
  frame,
  readhead,
  setReadhead,
  setHover,
  caseTitle,
  nameRef,
  extra,
}: {
  ui: SimUI<unknown>
  params: Params
  setParams: SetParam
  frame: Frame
  readhead: number | null
  setReadhead: (u: number | null) => void
  setHover: (u: number | null) => void
  caseTitle: string
  nameRef: RefObject<HTMLSpanElement | null>
  extra?: ReactNode
}) {
  const sim = ui.sim
  const box = useRef<HTMLDivElement>(null)
  const uOf = (e: { clientX: number }) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return 0
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
  }
  // With the pointer that drags: a second finger or the palm does not count.
  const dragging = useRef<null | { kind: 'read' | 'lamp' | 'cut'; id: number }>(null)
  const lampU = sim === 'junction' ? xToU(frame.zones, (params.lamp as number) * ((params.Wp as number) + (params.Wn as number))) : sim === 'crystal' ? (params.lamp as number) : null
  const setFromU = (kind: 'read' | 'lamp' | 'cut', u: number) => {
    if (kind === 'read') setReadhead(u)
    else if (kind === 'lamp') {
      const lamp = sim === 'junction' ? uToX(frame.zones, u) / ((params.Wp as number) + (params.Wn as number)) : u
      setParams({ lamp: Math.min(1, Math.max(0, lamp)) })
    } else setParams({ cut: Math.min(1, Math.max(0, (u - WELL) / (1 - 2 * WELL))) })
  }
  const down = (e: RPointerEvent) => {
    if (e.target !== e.currentTarget || dragging.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    const u = uOf(e)
    let kind: 'read' | 'lamp' | 'cut' = sim === 'mosfet' ? 'cut' : 'read'
    if (lampU !== null && (params.light as number) > 0 && Math.abs(u - lampU) < 0.04 && e.nativeEvent.offsetY < 40) kind = 'lamp'
    dragging.current = { kind, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
    setFromU(kind, u)
  }
  const move = (e: RPointerEvent) => {
    if (dragging.current?.id === e.pointerId) setFromU(dragging.current.kind, uOf(e))
    // Also while dragging, or the values would stay where the button was pressed.
    if (e.pointerType === 'mouse') setHover(uOf(e))
  }
  const up = (e: RPointerEvent) => {
    const d = dragging.current
    if (d?.id !== e.pointerId) return
    dragging.current = null
    if (d.kind !== 'read') setParams({}, { commit: true })
  }
  const badge = ui.badgeAt(frame)
  const badgeAt = Math.min(85, Math.max(15, badge.u * 100))
  return (
    <div
      ref={box}
      className="absolute inset-0 [container-type:size] cursor-crosshair touch-none select-none"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      // A pointer lost without a release would otherwise block every later one.
      onLostPointerCapture={up}
      onPointerLeave={() => setHover(null)}
      role="group"
      tabIndex={0}
      aria-label={sim === 'mosfet' ? m.cutHint : lampU !== null && (params.light as number) > 0 ? `${m.readheadHint} ${m.lampHint}` : m.readheadHint}
      onKeyDown={(e) => {
        // Alt+arrow is the guide's step, Ctrl and Cmd+arrow belong to the browser.
        if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return
        const d = e.key === 'ArrowRight' ? 0.01 : e.key === 'ArrowLeft' ? -0.01 : 0
        if (!d) return
        e.preventDefault()
        // The resting mouse gives way to the readhead, which the key moves.
        setHover(null)
        if (sim === 'mosfet') {
          setParams({ cut: Math.min(1, Math.max(0, (params.cut as number) + d)) }, { commit: true })
        } else if (e.shiftKey && lampU !== null && (params.light as number) > 0) {
          setFromU('lamp', Math.min(1, Math.max(0, lampU + d)))
          setParams({}, { commit: true })
        } else setReadhead(Math.min(1, Math.max(0, (readhead ?? 0.5) + d)))
      }}
    >
      {extra}
      <span
        ref={nameRef}
        data-effect
        className={cn('pointer-events-none absolute flex h-6 items-center gap-1.5 rounded-full border bg-background px-2.5 text-xs font-medium whitespace-nowrap', badge.bottom ? 'bottom-2' : 'top-2')}
        // Centred on the place but wholly in the device: here % is the badge's own width, cqw the device's.
        style={{ left: `${badgeAt}%`, transform: `translateX(clamp(8px - ${badgeAt}cqw, -50%, ${100 - badgeAt}cqw - 100% - 8px))` }}
      >
        <span className="size-2 rounded-full bg-red forced-color-adjust-none" />
        {caseTitle}
      </span>
      {readhead !== null && sim !== 'mosfet' && (
        <button
          type="button"
          aria-label={m.readheadRemove}
          className="absolute top-0 size-6 -translate-x-1/2 rounded-full"
          style={{ left: `${readhead * 100}%` }}
          onClick={() => {
            setReadhead(null)
            // The button goes with the readhead: the focus stays at the device, not at the top of the page.
            box.current?.focus()
          }}
        />
      )}
      {lampU !== null && (params.light as number) > 0 && (
        <span aria-label={m.lamp} role="img" className="pointer-events-none absolute top-0 h-2 w-8 -translate-x-1/2 rounded-b-md bg-warning/70 forced-color-adjust-none" style={{ left: `clamp(1rem, ${lampU * 100}%, 100% - 1rem)` }} />
      )}
      {ui.handles.filter((h) => !h.hidden?.(params)).map((h) => (
        <Handle key={h.key} ui={ui} h={h} params={params} setParams={setParams} frame={frame} />
      ))}
    </div>
  )
}

function Handle({ ui, h, params, setParams, frame }: { ui: SimUI<unknown>; h: SimUI<unknown>['handles'][number]; params: Params; setParams: SetParam; frame: Frame }) {
  const sp = spec(ui.sim, h.key)
  const z = frame.zones[h.zone]
  const u = ui.sim === 'mosfet' ? 1 - WELL : h.side === 'left' ? z?.u0 ?? 0 : z?.u1 ?? 1
  const start = useRef<{ id: number; x: number; pos: number; w: number } | null>(null)
  const own = (e: RPointerEvent) => start.current?.id === e.pointerId
  const v = params[h.key] as number
  const label = h.label()
  // At the screen's edge Safari would take the drag for a swipe through the history.
  const outerEnd = u < 0.01 ? 'left' : u > 0.99 ? 'right' : null
  return (
    <button
      type="button"
      role="slider"
      aria-label={m.drag(label)}
      aria-valuetext={fmtQ(v, sp.quantity)}
      aria-valuenow={Math.round(sp.toPos(v) * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        'absolute top-1/2 h-[min(2.75rem,44px)] w-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-sm after:absolute after:inset-y-0 after:left-1/2 after:w-1.5 after:-translate-x-1/2 after:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50',
        // In a low device its bar begins below the name of the effect, which sits above the base.
        h.strong ? 'after:top-[max(0px,2.125rem+min(1.375rem,22px)-50cqh)] after:bg-foreground' : 'after:bg-ring',
        // With forced colours the browser takes the background away, and the bar is nothing else.
        'forced-colors:after:bg-[CanvasText]',
        'pointer-coarse:w-[min(2.75rem,44px)] [@container(height<1.25rem)]:hidden',
        outerEnd === 'left' && 'pointer-coarse:translate-x-[4px] pointer-coarse:after:left-1.5',
        outerEnd === 'right' && 'pointer-coarse:-translate-x-[calc(100%+4px)] pointer-coarse:after:left-[calc(100%-0.375rem)]',
      )}
      style={{ left: `calc(${u * 100}% + ${u < 0.01 ? 4 : u > 0.99 ? -4 : 0}px)` }}
      onPointerDown={(e) => {
        e.stopPropagation()
        if (start.current || (e.pointerType === 'mouse' && e.button !== 0)) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const w = (e.currentTarget.parentElement?.clientWidth ?? 600) * 0.6
        start.current = { id: e.pointerId, x: e.clientX, pos: sp.toPos(v), w }
      }}
      onPointerMove={(e) => {
        const s = start.current
        if (!s || !own(e)) return
        setParams({ [h.key]: sp.fromPos(draggedPos(s.pos, e.clientX - s.x, s.w, outerEnd)) })
      }}
      onPointerUp={(e) => {
        if (!own(e)) return
        start.current = null
        setParams({}, { commit: true })
      }}
      onPointerCancel={(e) => {
        if (own(e)) start.current = null
      }}
      onLostPointerCapture={(e) => {
        if (own(e)) start.current = null
      }}
      onKeyDown={(e) => {
        // Alt+arrow is the guide's step, Ctrl and Cmd+arrow belong to the browser.
        if (e.altKey || e.ctrlKey || e.metaKey) return
        const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.02 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.02 : 0
        if (!d) return
        e.preventDefault()
        setParams({ [h.key]: sp.fromPos(Math.min(1, Math.max(0, sp.toPos(v) + d))) }, { commit: true })
      }}
    />
  )
}

function Wires({ ui, svgRef, base }: { ui: SimUI<unknown>; svgRef: React.RefObject<SVGSVGElement | null>; base: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [geo, setGeo] = useState<{ W: number; H: number; dev: [number, number]; src: [number, number]; under: number } | null>(null)
  useEffect(() => {
    const el = ref.current?.parentElement
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      // The rows of the wide bench in SimRoot.
      const [, , deviceRow, dimsRow, , , , sourceRow] = Array.from<Element | undefined>(el.children)
      const dev = deviceRow?.getBoundingClientRect()
      const src = sourceRow?.getBoundingClientRect()
      if (!dev || !src) return
      setGeo({ W: r.width, H: r.height, dev: [dev.top - r.top, dev.bottom - r.top], src: [src.top - r.top, src.bottom - r.top], under: dimsRow?.clientHeight ? 12 : 6 })
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])
  const paths: { d: string; flow: string }[] = []
  if (geo) {
    const { W, dev, src, under } = geo
    const yDev = (dev[0] + dev[1]) / 2
    const ySrc = (src[0] + src[1]) / 2
    const x0 = 6
    const x1 = W - 6
    if (ui.sources.length === 1) {
      const sw = Math.min(420, W - 32)
      const sl = (W - sw) / 2
      paths.push({ d: `M${sl} ${ySrc}H${x0}V${yDev}H16`, flow: 'main' })
      paths.push({ d: `M${W - 16} ${yDev}H${x1}V${ySrc}H${sl + sw}`, flow: 'main' })
    } else {
      // Each wire runs the way its current flows in the npn (nFET): into base and collector, out of the
      // emitter and split at the node between the two sources (j_E = j_B + j_C).
      const sw = Math.min(360, (W - 48) / 2)
      const below = src[1] + 6
      const node = W / 2
      const bip = ui.sim === 'bipolar'
      const bx = bip ? 16 + base * (W - 32) : W / 2
      const [out, into, main] = bip ? ['jE', 'jB', 'jC'] : ['IS', 'IB', 'ID']
      paths.push({ d: `M16 ${yDev}H${x0}V${below}H${node}V${ySrc}`, flow: out })
      paths.push({ d: `M${node} ${ySrc}H${16 + sw}`, flow: into })
      paths.push({ d: `M${node} ${ySrc}H${W - 16 - sw}`, flow: main })
      paths.push({ d: `M16 ${ySrc}H${x0 + 7}V${dev[1] + under}H${bx}V${dev[1]}`, flow: into })
      paths.push({ d: `M${W - 16} ${ySrc}H${x1}V${yDev}H${W - 16}`, flow: main })
      if (ui.sim === 'mosfet') paths.push({ d: `M${W / 2} ${dev[0] - 12}V${dev[0] + 24}`, flow: 'none' })
    }
  }
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0">
      {geo && (
        // The wire of the source runs below the sources, outside the box.
        <svg ref={svgRef} width={geo.W} height={geo.H} className="absolute inset-0 overflow-visible">
          {paths.map((p, i) => (
            <g key={i}>
              <path d={p.d} fill="none" stroke="var(--ring)" strokeWidth="1.5" />
              <path data-flow={p.flow} d={p.d} fill="none" stroke="var(--foreground)" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 23" style={{ opacity: 0 }} />
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}

// The value of the diffusion length shows over its arrow at the bottom of the base.
function LengthValue({ zone, children }: { zone: { u0: number; u1: number }; children: ReactNode }) {
  const strip = useRef<HTMLSpanElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const place = () => {
    const el = strip.current
    const box = el?.offsetParent
    if (!el || !box || !label.current) return
    const o = box.getBoundingClientRect()
    const inBox = (e: Element): Box => {
      const r = e.getBoundingClientRect()
      return { left: r.left - o.left, top: r.top - o.top, right: r.right - o.left, bottom: r.bottom - o.top }
    }
    const s = inBox(el)
    const spot = freeSpot(label.current.getBoundingClientRect(), s, inBox(box), Array.from(box.querySelectorAll('[role="slider"], [data-effect]'), inBox))
    el.style.visibility = spot ? '' : 'hidden'
    if (!spot) return
    label.current.style.left = `${spot.left - s.left}px`
    label.current.style.top = `${spot.top - s.top}px`
  }
  // The zones, handles and the name of the effect move with every render, the window without one.
  useLayoutEffect(place)
  useLayoutEffect(() => {
    const ro = new ResizeObserver(place)
    for (const el of [strip.current?.offsetParent, label.current]) if (el) ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <span ref={strip} className="group/ln absolute bottom-0 h-5" style={{ left: `${zone.u0 * 100}%`, width: `${Math.max(4, (zone.u1 - zone.u0) * 100)}%` }}>
      {/* Transparent, not hidden: the keyboard must reach the value, which shows on focus. */}
      <span ref={label} className="pointer-events-none absolute rounded-sm border bg-background px-1.5 text-xs whitespace-nowrap opacity-0 group-focus-within/ln:pointer-events-auto group-focus-within/ln:opacity-100 group-hover/ln:pointer-events-auto group-hover/ln:opacity-100">
        {children}
      </span>
    </span>
  )
}

function DeviceExtras({ ui, state, frame, fading }: { ui: SimUI<unknown>; state: unknown; frame: Frame; fading: boolean }) {
  if (ui.sim === 'junction') {
    const s = state as JunctionState
    const direct = s.params.material === 'GaAs' || s.params.material === 'GaN'
    // As in the picture, but while a new device fades in, its own values at once.
    const glow = fading ? glowStrength(s) : frame.scalars.glow
    if (!direct || glow < 0.05 || s.params.metal) return null
    const nm = (fading ? s.lambda : frame.scalars.lambda) * 1e7
    const kind = nm > 780 ? 'ir' : nm < 380 ? 'uv' : 'visible'
    const u = (frame.zones[1].u0 + frame.zones[1].u1) / 2
    return (
      <span className="pointer-events-none absolute bottom-2 -translate-x-1/2 [@container(height<4rem)]:hidden rounded-full border bg-background px-2 py-0.5 font-mono text-xs whitespace-nowrap" style={{ left: `${u * 100}%` }}>
        <Computed formula="lambda" quantity="lambda" value={s.lambda} className="pointer-events-auto">{m.lightColour(`${formatTrim(Math.round(nm))} nm`, kind)}</Computed>
      </span>
    )
  }
  if (ui.sim === 'bipolar') {
    const s = state as { LB: number; wB: number; params: { type: string } }
    if (!(s.wB > 0)) return null
    return (
      <LengthValue zone={frame.zones[2]}>
        <Computed formula="LB" quantity="Ln" value={s.LB}>
          <Tex math={s.params.type === 'npn' ? 'L_n' : 'L_p'} /> = {formatWithUnits(s.LB, QUANTITIES.Ln.units)}
        </Computed>
      </LengthValue>
    )
  }
  if (ui.sim === 'mosfet') {
    return (
      // In a very low device (phone in landscape with the guide's card) it would lie on the effect badge.
      <span className="absolute top-1 left-1/2 -translate-x-1/2 [@container(height<4rem)]:hidden rounded-full border bg-background px-2 py-0.5 font-mono text-xs whitespace-nowrap">
        <Tex math="E_{ox}" /> <Computed formula="Eox" quantity="Eox" value={Math.abs(frame.scalars.Eox)} result={Math.abs((state as { Eox: number }).Eox)} />
      </span>
    )
  }
  return null
}
