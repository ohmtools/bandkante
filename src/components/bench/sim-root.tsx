import { ChevronDown, Link2, RotateCcw, Wrench } from 'lucide-react'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react'

import { Sub } from '@/components/sub'
import { Badge, ChannelTile, LampControl, LifetimeTile, MaterialTile, ParamSlider, Source, Thermometer, Tile, TimeBar, type SetParam } from '@/components/bench/controls'
import { BenchContext, Computed, fmtQ, ValueField, type BenchValues } from '@/components/bench/fields'
import { createPortal } from 'react-dom'
import { ShadowControl } from '@/components/bench/shadows'
import { CanvasBox, useCanvas } from '@/components/bench/stage'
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
import { GUTTER, pickTimeLevel, spread, timeWidths } from '@/lib/layout'
import { reanchor, layout as layoutDots, mostDots, settling, type Anchored } from '@/lib/particles'
import { fieldUnit, onTrack, spec } from '@/lib/params'
import { storedClient } from '@/lib/compute'
import { Clock, makeProcess, shownFrame, shownScalar, nextStart, type Process } from '@/lib/process'
import type { TransientStart } from '@/lib/transient'
import { QUANTITIES } from '@/lib/quantities'
import type { Detected } from '@/lib/sims/common'
import { glowStrength, type JunctionState } from '@/lib/sims/junction'
import { autoSlow, type Tempo } from '@/lib/tempo'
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
  /** Strom über der Zeit des laufenden Vorgangs (Umschalten, Licht) */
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
  /** Platz im Header für die Zeitsteuerung (breit) */
  timeSlot?: HTMLElement | null
  /** wie knapp sie dort steht (App misst den Header) */
  timeLevel?: 0 | 1 | 2
  shadows: readonly Shadow[]
  setShadows: (list: Shadow[]) => void
  applyShadow: (s: Shadow) => void
  /** Anleitung als Karte über dem Bauelement (wo sie keine Seitenleiste ist) */
  guide?: ReactNode
  /**
   * Die Seitenleisten mit der Laufzeit dieses Renderns. Früher meldete ein Effekt sie an App zurück:
   * jedes Ändern renderte zweimal, beim Gleiten der Anleitung bis zur Warnung „Maximum update depth“
   */
  panels: (r: SimRuntime) => ReactNode
}

/** Enden der Skala einer Quelle mit Einheit, die 0 in der Mitte */
const ends = (a: number, b: number) => [`−${formatTrim(a)} V`, '0', `+${formatTrim(b)} V`]
/** Beim gespiegelten Regler (pnp, pFET) tauschen die Enden ihr Vorzeichen */
const flipTicks = (t: string[], sign: number) => (sign < 0 ? t.map((s) => (s[0] === '−' ? `+${s.slice(1)}` : s[0] === '+' ? `−${s.slice(1)}` : s)) : t)
/** Die Enden einer Quelle aus ihrem Regler: beim pn-Übergang nach Material und W_g */
const sourceTicks = (sim: Sim, key: string, p: Params, c: Constants): string[] => {
  const sp = spec(sim, key)
  const mat = p.material as Material | undefined
  return ends(-sp.fromPos(0, c, mat), sp.fromPos(1, c, mat))
}

/**
 * Zeigt die Messung den Strom über der Zeit? Bis 1,5 × Dauer; mit reduzierter Bewegung steht die Uhr am
 * Ende, dort nur, solange man durch den Vorgang schrittet
 */
const transientShown = (p: Process, t: number, reduce: boolean) => p.transient !== null && t < p.duration * (reduce ? 1 : 1.5)

export function SimRoot(props: Props) {
  const { ui, params, setParams, constants, lens } = props
  const sim = ui.sim
  const reduce = useReducedMotion()
  const step = useStep()
  const narrow = step === 'narrow'
  const short = useMedia(SHORT_QUERY)
  // breit und nicht niedrig; unter 600 px Höhe (auch breit, mit Seitenleisten) Bauelement und Linse
  // nebeneinander wie auf dem Telefon quer
  const wideLayout = step === 'wide' && !short

  // Modell, Erkennung, Bild
  const state = useMemo(() => ui.evaluate(params, constants), [ui, params, constants])
  const detected = useMemo(() => ui.detect(state, constants), [ui, state, constants])
  const target = useMemo(() => ui.frame(state), [ui, state])
  const plan = useMemo(() => ui.plan(state, target), [ui, state, target])
  const values = useMemo(() => ui.values(state, constants), [ui, state, constants])
  const tauMain = ui.tauMain(state)

  // Uhr und Vorgang
  const clock = useRef(new Clock()).current
  const proc = useRef<Process>(makeProcess(target, target, 0))
  const prev = useRef<{ state: unknown; params: Params } | null>(null)
  const anchored = useRef<Anchored>(reanchor(null, plan, 0))
  const settled = useRef<{ state: unknown; params: Params }>({ state, params })
  // Nummer der gespeicherten Lösung, auf die gewartet wird (0: keine); ältere Antworten sind veraltet
  const pendingJob = useRef(0)
  // der gezeigte Stand des abgelösten Vorgangs, bei dem der wartende Auftrag beginnt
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
    // Gleiten mit der längeren Hauptzeit von vorher und nachher: beim Abschalten des MOSFET (Hauptzeit
    // 0 unter der Schwelle) sprang der Kanal sonst in einem Bild weg
    const tau = crossfade ? 0 : Math.max(tauMain, ui.tauMain(p.state))
    // Automatisch anpassen: nie während eines laufenden Vorgangs; auch nach einem neuen Bauelement
    let slow = tempoRef.current.slow
    const tauAuto = crossfade ? tauMain : tau
    if (tempoRef.current.auto && !running && tauAuto > 0) {
      const next = autoSlow(slow, tauAuto)
      if (next !== slow) {
        slow = next
        props.setTempo({ slow: next })
      }
    }
    // Vorgang mit gespeicherter Lösung (Speicherladung, Licht): sofort im Worker rechnen. Bis sie da
    // ist (50 bis 400 ms), wartet das Bild: Dichten, Bänder und Zonen stehen, denn die Lösung bestimmt
    // auch die Spannung am Übergang (in der Speicherphase bleibt er in Durchlass). Dann beginnt der
    // Vorgang genau bei diesem Bild. Beim Ziehen ersetzt jeder neue Auftrag den wartenden, gerechnet
    // wird von den Einstellungen vor der Geste aus.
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
      // Er beginnt genau beim gezeigten Bild, auch mitten in einem anderen Vorgang (sonst sprängen
      // Dichten und Bänder auf den stationären Zustand davor). Wartet schon ein Auftrag (für p.state),
      // steht das Bild bei dem Stand, den jener mitbekam.
      const waiting = pendingJob.current !== 0
      const regions = stored.regions(state)
      const start = nextStart(before, tBefore, stored.regions(waiting ? p.state : settled.current.state), regions, waiting ? { start: pendingStart.current } : undefined)
      pendingStart.current = start
      const to = { state, params }
      const id = storedClient.request({ sim, from: settled.current.params, to: params, constants, start }, (tr) => {
        if (!alive.current || pendingJob.current !== id) return
        pendingJob.current = 0
        pendingStart.current = undefined
        settled.current = to
        const now = shownFrame(proc.current, clock.t)
        proc.current = tr ? makeProcess(now, target, Math.max(tau, 1e-30), { transient: tr, regions }) : makeProcess(now, target, Math.max(tau, 1e-30))
        clock.restart()
        if (reduce || tempoRef.current.slow === 1) clock.finish(proc.current.duration)
      })
      pendingJob.current = id
    } else {
      pendingJob.current = 0
      pendingStart.current = undefined
      settled.current = { state, params }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  // Beim Wechsel der Simulation keine Antwort mehr für die alte
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // Schatten: aus ihren Einstellungen neu gerechnet (mit den Konstanten von damals)
  const shadows = useMemo<ShownShadow[]>(
    () =>
      props.shadows.map((sh) => {
        const c = shadowConstants(sh)
        const st = ui.evaluate(sh.params, c)
        return { id: sh.id, params: sh.params, constants: c, color: sh.color, state: st, frame: ui.frame(st) }
      }),
    [props.shadows, ui],
  )

  // Lesekopf (u im Bild); beim MOSFET ist der Schnitt der Lesekopf
  const [readhead, setReadhead] = useState<number | null>(null)
  const [hoverU, setHoverU] = useState<number | null>(null)
  const readU = sim === 'mosfet' ? WELL + (1 - 2 * WELL) * (params.cut as number) : readhead
  const showU = sim === 'mosfet' ? readU : (hoverU ?? readhead)

  // Zeichnen
  // Beim allerersten Öffnen des pn-Übergangs: das Gedankenexperiment (auch aus der Anleitung). Es zählt
  // Bildschirmzeit in s, die nur ohne Pause läuft; mit Metall statt p-Gebiet gibt es keins.
  const intro = useRef<number | null>(null)
  useEffect(() => {
    if (sim !== 'junction' || reduce) return
    const start = () => (intro.current = 0)
    if (!load('intro', false, (v): v is boolean => typeof v === 'boolean')) {
      start()
      save('intro', true)
    }
    window.addEventListener('bandkante:intro', start)
    return () => window.removeEventListener('bandkante:intro', start)
  }, [sim, reduce])
  const device = useCanvas((ctx, W, H, pal) => {
    // Schritte zurück dürfen unter 0 gehen (gezeichnet wird ab 0): n zurück und n vor geben dasselbe Bild
    if (intro.current !== null) {
      const t = Math.max(0, intro.current) / 3.6
      if (t < 1 && !params.metal) {
        drawThought(ctx, pal, W, H, t, JUNCTION_AT, target.zones[1])
        return
      }
    }
    const fr = shownFrame(proc.current, clock.t)
    // vor dem Beginn (Schritt zurück) steht die Uhr unter 0: nicht unter das Überblenden hinaus
    const k = proc.current.crossfade && clock.t < proc.current.duration ? Math.min(1, Math.max(0, clock.t / proc.current.duration)) : 1
    const { dots, flashes } = layoutDots(anchored.current, clock.phase, fr.zones)
    ui.drawDevice({ ctx, pal, W, H, frame: fr, dots, flashes, readhead: sim === 'mosfet' ? null : readU, fade: 0.25 + 0.75 * k }, state, params)
    lastDots.current = dots
  })
  const lastDots = useRef<ReturnType<typeof layoutDots>['dots']>([])
  const lensCanvas = useCanvas((ctx, W, H, pal) => {
    const fr = shownFrame(proc.current, clock.t)
    ui.drawLens({ ctx, pal, W, H, lens, frame: fr, shadows: shadows.map((sh) => ({ frame: sh.frame, state: sh.state, color: shadowCanvasColor(pal, sh.color) })), dots: lastDots.current, readhead: readU }, state)
  })
  const wireRef = useRef<SVGSVGElement>(null)

  // Schleife: läuft, solange sich etwas bewegt
  const [, setTick] = useState(0)
  useEffect(() => {
    let raf = 0
    let last = 0
    let lastUi = 0
    // Punkte je Draht als reine Funktion der Teilchenzeit: Versatz = off0 + v·(Phase − phase0). Ein
    // neuer Anker nur bei einem neuen Vorgang (dort stetig angesetzt), das Tempo aus dem Zielstrom; so
    // geben Schritte vor und zurück dasselbe Bild (aufsummiert lag der Versatz danach daneben)
    const wires = new Map<string, { phase0: number; off0: number; v: number }>()
    let wireProc: Process | null = null
    let lastPhase = clock.phase
    // Gezeichnet wird nur, wenn sich etwas bewegt hat (Pause, reduzierte Bewegung nach dem Ende)
    let shownT = NaN
    let shownProc: Process | null = null
    let moreBefore = false
    // Der Vorgang, den die Oberfläche zuletzt zeigte, und ob er da schon vorbei war
    let uiProc: Process | null = null
    let uiDone = true
    let shownSvg: SVGSVGElement | null = null
    const frame = (ts: number) => {
      const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0
      last = ts
      const tp = tempoRef.current
      clock.advance(dt, tp.slow, tp.particles, reduce, proc.current.duration)
      // vorbei ist es erst, wenn es ohne Pause zu Ende läuft (in der Pause bleibt es zurückschrittweise)
      if (intro.current !== null && !clock.paused) {
        intro.current += dt
        if (intro.current > 3.6) intro.current = null
      }
      const tShown = Math.min(clock.t, proc.current.duration)
      const moved = tShown !== shownT || clock.phase !== lastPhase || proc.current !== shownProc || intro.current !== null
      shownT = tShown
      shownProc = proc.current
      if (moved) {
        device.paint()
        lensCanvas.paint()
      }
      // Punkte auf den Drähten: Tempo nach dem Logarithmus des Stroms
      const svg = wireRef.current
      lastPhase = clock.phase
      // neu gezeichnete Drähte (Fenster anders breit) auch, wenn sonst alles steht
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
      // das Diagramm „Strom über der Zeit“ bleibt bis 1,5 × Dauer (`transientShown`): so lange weiter
      // rendern, danach einmal, damit es verschwindet
      // ebenso, bis die Zahl der Punkte steht: die Linse nennt, was einer bedeutet
      const more = transientShown(proc.current, clock.t, reduce) || settling(anchored.current, clock.phase)
      if (ts - lastUi > 100) {
        lastUi = ts
        setProcessActive(active && !clock.paused)
        // Ein neuer Vorgang und sein Ende rendern je einmal, auch in der Pause (die gespeicherte Lösung
        // kommt aus dem Worker) und wenn er schon vorbei ist (reduzierte Bewegung, Echtzeit): sonst
        // zeigten Plaketten und Maße den Stand davor. In der Pause rendern die Schritte selbst neu.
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

  // Tastatur: Leertaste Pause, Komma und Punkt Schritte (nicht in Eingabefeldern; auf Reglern schon,
  // die nutzen nur Pfeile, Bild auf/ab, Pos1 und Ende, und dort steht die Tastatur meistens)
  const stepBy = useCallback(
    (dir: 1 | -1) => {
      const tp = tempoRef.current
      clock.step(dir, tp.step, tp.slow, tp.particles, reduce)
      // auch das Gedankenexperiment geht um einen Schritt weiter oder zurück
      if (intro.current !== null) intro.current += dir * tp.step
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
        // ein Griff ist auch ein <button>, hat aber keinen Klick: dort pausiert sie wie auf jedem Regler
        if (t?.closest('button:not([role="slider"])')) return
        e.preventDefault()
        // gehaltene Leertaste schaltet nicht im Takt der Wiederholung hin und her
        if (!e.repeat) togglePause()
      } else if (e.key === ',') stepBy(-1)
      else if (e.key === '.') stepBy(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stepBy, togglePause])

  // Laufzeit an die Seitenleisten
  const frameNow = shownFrame(proc.current, clock.t)
  // nur ein Vorgang mit Speicherzeit (Durchlass nach Sperr), nicht jeder Vorgang in Sperrrichtung
  const storage =
    sim === 'junction' && !params.metal && proc.current.transient !== null && Number.isFinite(proc.current.transient.ts) && clock.t < proc.current.duration && (params.U as number) < 0
  const tr = proc.current.transient
  const trNow = tr && transientShown(proc.current, clock.t, reduce) ? { times: tr.times, j: tr.j, t: clock.t, ts: tr.ts } : null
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
    // keine Marke jenseits der Grenzen der Regler: dorthin käme man nicht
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

  // --- Teile der Werkbank -------------------------------------------------------------------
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

  // Auf dem Telefon steht das Gate bei den Quellen (unten), nicht im Aufbau: es ist die Spannung,
  // die man am MOSFET am häufigsten stellt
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
    if (contact && params.metal) return <ContactChoice key={i} params={params} setParams={setParams} />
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
      />
    )
  })

  // Die Lampe braucht weniger Platz als die Regler der Gebiete links und rechts
  const headCols = ui.head[1]?.kind === 'lamp' ? 'grid-cols-[1fr_0.7fr_1fr]' : 'grid-cols-3'

  // Hochkant steht das Gate zuerst über die ganze Breite, darunter die beiden anderen nebeneinander;
  // quer in der Mitte zwischen ihnen, wie am Bauelement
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
      // auf dem Telefon (hochkant und quer) ohne Skala: Bauelement und Linse brauchen die Höhe
      ticks={phone ? [] : flipTicks(sourceTicks(sim, s.key, params, constants), sign)}
      className={cn(
        sourceList.length === 1 ? 'mx-auto w-full max-w-[420px]' : 'w-full max-w-[360px]',
        i === gateAt && 'mx-auto',
        phone && 'h-14',
        // hochkant zu zweit nebeneinander, ein Gate über beiden; der Name weicht, wo er nicht passt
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
        <Button variant="outline" size="sm" className="min-w-0 gap-1 font-medium" aria-label={`${m.lens}: ${lensName(lens)}`}>
          <span className="truncate">{lensName(lens)}</span>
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
      // Telefon (hochkant und quer) immer das Menü; sonst die Tabs, solange sie ganz in die Zeile passen.
      // Nie eine Leiste, die scrollt: passt sie nicht (iPad quer mit offener Landkarte), das Menü.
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
        extra={<DeviceExtras ui={ui} state={state} frame={frameNow} fading={proc.current.crossfade && clock.t < proc.current.duration} />}
      />
    </CanvasBox>
  )

  const readout = showU !== null ? ui.readout(state, frameNow, showU, lens) : []
  // Lupe: wie viele Träger je cm³ ein Punkt bedeutet
  const scaleText = (() => {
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
  // MOSFET: der Schnitt ist der Lesekopf, sein Wert steht immer da. In der Linse gibt es keine Stelle,
  // die immer frei wäre (die Bänder wandern mit U_GS, der pFET spiegelt sie): er steht darunter.
  const cutReadout = sim === 'mosfet' && readout.length > 0
  const readoutTexts = readout.map((r) => `${r.q} = ${readValue(r.q, r.v)}`)
  const scaleParts = scaleText.map((t) => (
    <span key={t} className="whitespace-nowrap">
      {t}
    </span>
  ))
  // Zeile unter der Linse; ist sie niedrig (Telefon mit der Karte der Anleitung), braucht das Bild sie selbst
  const below = 'shrink-0 font-mono text-xs leading-4 text-muted-foreground [@container(height<7.5rem)]:hidden'
  const lensBox = (
    <div className="flex h-full min-h-0 flex-col gap-1 [container-type:size]">
    <CanvasBox c={lensCanvas} label={`${m.lens}: ${lensName(lens)}`} className="flex-1 rounded-lg border bg-card">
      {/* in der Linse nur, wo beide Trägerarten in eine Zeile neben „Ort x →“ passen; zwei Zeilen lägen über L_n */}
      {scaleText.length > 0 && (
        <span className="pointer-events-none absolute bottom-1 left-2 hidden max-w-[calc(100%-4.25rem)] gap-x-3 rounded-sm bg-card/80 px-1 font-mono text-[11px] text-muted-foreground @min-[32.5rem]:flex">
          {scaleParts}
        </span>
      )}
      {showU !== null && readout.length > 0 && !cutReadout && (
        <div
          className="pointer-events-none absolute top-7 w-max rounded-sm border bg-background px-2 py-0.5 font-mono text-xs"
          // unter den Achsentiteln, auf der Seite des Lesekopfs mit mehr Platz; bricht um statt hinauszuragen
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
        {/* jeder Wert bleibt mit seinem Zeichen in einer Zeile (`inline-block` bricht nur, was breiter ist als sie) */}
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
    {scaleText.length > 0 && <p className={cn(below, 'flex flex-wrap gap-x-3 @min-[32.5rem]:hidden')}>{scaleParts}</p>}
    </div>
  )

  const manyBadges = ui.badges.length > 2
  // Inhalt des Aufbaus aus diesem Rendern (über eine Ref lag er ein Rendern zurück). Quer (niedrig) in
  // zwei Spalten, damit er unter den Knopf passt: links Umgebung, rechts die Regler der Gebiete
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
  // Auf dem Telefon oben links über dem Bauelement, mit Namen: das Symbol der Einstellungen (Header)
  // ist ein anderes, sonst hielt man beide für dasselbe
  const setupButton = (
    <Popup
      kind="popover"
      title={m.setup}
      align="start"
      side="bottom"
      className={short ? 'w-[min(44rem,calc(100vw-2rem))]' : 'compact:w-[min(26rem,calc(100vw-2rem))]'}
      trigger={
        <Button variant="outline" size="sm" className="shrink-0 gap-1.5 font-medium">
          <Wrench aria-hidden />
          {m.setup}
          <ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      }
    >
      {setupContent}
    </Popup>
  )
  // Breit und quer (niedrig) steht die Zeitsteuerung im Header (Platz dort von App), sonst oben rechts
  // in der Werkbank, gleich unter dem Header
  const inHeader = (wideLayout || short) && !!props.timeSlot
  // iPad hochkant: oben rechts in der Zeile mit Thermometer und Kacheln
  const onTop = step === 'compact' && !short
  // Quer auf einem sehr schmalen Telefon (iPhone SE), wo der Header sie nicht hält: ganz oben in der
  // Werkbank, rechts neben dem Aufbau (wie hochkant), nie zwischen Linse und Quellen
  const besideSetup = short && !inHeader
  // Neben dem Aufbau (Telefon hochkant, quer ohne Platz im Header) und neben Thermometer und Kacheln
  // (iPad hochkant): so knapp wie nötig, gemessen
  const [timeRowEl, setTimeRowEl] = useState<HTMLDivElement | null>(null)
  const rowLevel = useRowTimeLevel(timeRowEl)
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
      // quer, wenn der Header sie nicht hält: knapp wie dort (nur Pause und Verhältnis), oben neben dem Aufbau
      place={inHeader || besideSetup ? 'header' : onTop ? 'top' : narrow ? 'phone' : 'bench'}
      level={inHeader ? (props.timeLevel ?? 0) : narrow || besideSetup || onTop ? rowLevel : 0}
    />
  )
  // Telefon hochkant: die erste Zeile der Werkbank, wie die obere Zeile auf dem iPad hochkant
  // (Aufbau links, Zeit rechts)
  const topRow = narrow && (
    <div ref={setTimeRowEl} className="flex shrink-0 items-center justify-between gap-1">
      {setupButton}
      {timeBar}
    </div>
  )
  // Plaketten auf den Drähten; die Zeitsteuerung nur hier, wenn sie weder im Header noch oben steht
  // (ein breites Fenster, bevor App den Platz im Header gesetzt hat)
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

  // Telefon hochkant, niedriges Fenster (iPhone SE unter Safaris Leisten): die Werkbank ist dort ein
  // Größen-Container, nach ihrer Höhe weichen die Maßzeile, dann mit der Karte der Anleitung auch die
  // Linse. Nicht nach der Fensterhöhe: die Leiste unten ist beim MOSFET höher (dort wird vorher schon das
  // Bauelement niedriger). Quer ebenso: mit der Karte weichen die Maßzeile, dann die Plaketten.
  const guideCard = narrow && !!props.guide
  const lensYields = guideCard && '[@container(height<21.25rem)]:hidden'

  return (
    <BenchContext value={bench}>
      {wideLayout ? (
        // overflow-hidden: die letzte Sicherung, dass nie die Seite scrollt; die Höhen sind so gewählt,
        // dass nichts abgeschnitten wird (geprüft bis 600 px Fensterhöhe)
        <div className={cn('flex min-h-0 flex-1 gap-2 overflow-hidden pt-4 pb-3', GUTTER)}>
          <aside aria-label={m.environment} className="flex w-[84px] shrink-0 flex-col items-center gap-2">
            <Thermometer sim={sim} params={params} setParams={setParams} marks={marksMemo.T} />
            <div className="mt-4 flex w-full flex-col gap-2">{tiles}</div>
            <div className="mt-auto pt-2">{linkButtons}</div>
          </aside>
          <section aria-label={m.simsLabel} className="relative mx-auto flex w-full max-w-[1500px] min-w-0 flex-1 flex-col gap-2">
            <Wires ui={ui} svgRef={wireRef} base={sim === 'bipolar' ? (frameNow.zones[2].u0 + frameNow.zones[2].u1) / 2 : 0.5} />
            <div className={cn('grid h-[72px] shrink-0 items-start gap-4 px-4', headCols)}>{head}</div>
            {/* unter 700 px Höhe (iPad quer mit Safaris Leisten) geringere Mindesthöhen: nichts läuft über */}
            <div className="relative min-h-[110px] flex-[200] px-4 [@media(height<700px)]:min-h-24">{deviceBox}</div>
            <div className="h-9 shrink-0 px-4">{dims}</div>
            <div className="shrink-0 px-4">{lensTabs}</div>
            <div className="min-h-[140px] flex-[250] px-4 [@media(height<700px)]:min-h-28">{lensBox}</div>
            <div className="shrink-0 px-4">{timeRow}</div>
            <div className={cn('flex shrink-0 gap-4 px-4', ui.sources.length > 1 ? 'justify-between' : 'justify-center')}>{sources}</div>
          </section>
        </div>
      ) : (
        <div className={cn('flex min-h-0 flex-1 flex-col gap-2 overflow-hidden pt-3 pb-2', GUTTER, (narrow || short) && '[container-type:size]')}>
          {topRow}
          {!narrow && !short && (
            <div ref={setTimeRowEl} className="flex shrink-0 items-center gap-4">
              {/* darf unter seine 11,5rem nur, wenn auch die knappste Zeitsteuerung sonst nicht passt */}
              <div className="max-w-52 min-w-34 flex-[1_1_11.5rem]">
                <Thermometer sim={sim} params={params} setParams={setParams} marks={marksMemo.T} horizontal />
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {tiles}
                {linkButtons}
              </div>
              <div className="ml-auto">{timeBar}</div>
            </div>
          )}
          {!narrow && !short && <div className={cn('grid shrink-0 items-start gap-4', headCols)}>{head}</div>}
          {/* Telefon quer: knapp, damit Bauelement und Linse bleiben */}
          {/* darf schrumpfen (ihr Text scrollt dann in ihr), damit die Werkbank nie überläuft */}
          {/* auf dem Telefon hochkant nie unter drei Zeilen Text: dort weicht vorher die Linse */}
          {props.guide && <div className={cn('flex shrink flex-col rounded-lg border bg-card p-3 short:min-h-0 short:px-3 short:py-1.5', guideCard ? 'min-h-30 [@container(height<13.75rem)]:min-h-24 [@container(height<13.75rem)]:p-2' : 'min-h-18')}>{props.guide}</div>}

          {short ? (
            <div className="flex min-h-0 flex-1 gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {/* oben links wie auf dem Telefon hochkant, in einer Zeile mit dem Menü der Linse; die
                    Zeitsteuerung rechts daneben, wenn sie nicht in den Header passt */}
                <div ref={besideSetup ? setTimeRowEl : undefined} className={cn('flex shrink-0 items-center justify-between gap-1', besideSetup && 'h-9')}>
                  {setupButton}
                  {besideSetup && timeBar}
                </div>
                <div className="relative min-h-0 flex-1">{deviceBox}</div>
                <div className={cn('h-8 shrink-0', !!props.guide && '[@container(height<21rem)]:hidden')}>{dims}</div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {/* so hoch wie die Zeile daneben: Bauelement und Linse beginnen auf einer Höhe */}
                <div className={cn('flex shrink-0 items-center *:flex-1', besideSetup && 'h-9')}>{lensTabs}</div>
                <div className="min-h-0 flex-1">{lensBox}</div>
              </div>
            </div>
          ) : (
            <>
              {/* die Mindesthöhen gering: ein niedriges Fenster (unter 700 px) passt so ohne Scrollen */}
              <div className={cn('relative', narrow ? cn('shrink grow-0 basis-40 [@media(height<700px)]:basis-32', guideCard ? 'min-h-13 [@container(height<13.75rem)]:min-h-10' : cn('min-h-13 [@container(height<15.75rem)]:basis-14!', gateSource && '[@container(15.75rem<=height<23rem)]:basis-24!')) : 'min-h-24 flex-[200] [@media(height<800px)]:min-h-18')}>{deviceBox}</div>
              <div className={cn('h-8 shrink-0', narrow && (guideCard ? '[@container(height<28.75rem)]:hidden' : '[@container(height<18.25rem)]:hidden'))}>{dims}</div>
              <div className={cn('shrink-0', lensYields)}>{lensTabs}</div>
              <div
                className={cn(
                  'min-h-20 flex-[250] compact:min-h-24 compact:[@media(height<800px)]:min-h-18',
                  narrow && (guideCard ? '[@container(height<23.75rem)]:min-h-16' : '[@container(height<13.75rem)]:min-h-10'),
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
              <div className={cn('shrink-0', short && !!props.guide && '[@container(height<19rem)]:hidden')}>{timeRow}</div>
              <div className={cn('flex shrink-0 gap-4', sourceList.length > 1 ? 'justify-between' : 'justify-center')}>{sources}</div>
            </>
          )}
        </div>
      )}
      {inHeader && props.timeSlot && createPortal(timeBar, props.timeSlot)}
      {props.panels(runtime)}
    </BenchContext>
  )
}

/**
 * Stufe der Zeitsteuerung in einer Zeile der Werkbank (`TimeLevel`, ohne 3): was alles andere darin samt
 * Abständen übrig lässt. Ein dehnbares Kind (das Thermometer) zählt mit seiner Grundbreite: mit der
 * gerade gezeigten hinge die Messung an ihrem eigenen Ergebnis.
 */
function useRowTimeLevel(row: HTMLElement | null): 0 | 1 | 2 {
  const [level, setLevel] = useState<0 | 1 | 2>(0)
  useLayoutEffect(() => {
    if (!row) return
    const measure = () => {
      const widths = timeWidths()
      if (!widths) return
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      const others = Array.from(row.children).filter((el) => !el.querySelector('[data-time-speed]'))
      const used = others.reduce((w, el) => w + (parseFloat(getComputedStyle(el).flexBasis) || el.getBoundingClientRect().width) + gap, 0)
      setLevel(pickTimeLevel(widths, row.clientWidth - used, false) as 0 | 1 | 2)
    }
    const ro = new ResizeObserver(measure)
    // auch die Kinder: die Texte der Kacheln ändern ihre Breite, die der Zeile nicht
    for (const el of [row, ...Array.from(row.children)]) ro.observe(el)
    const speed = row.querySelector('[data-time-speed]')
    if (speed) ro.observe(speed)
    measure()
    return () => ro.disconnect()
  }, [row])
  return level
}

function readValue(q: string, v: number): string {
  if (q === 'n' || q === 'p') return `${formatNumber(v)} cm⁻³`
  if (q === 'E') return formatWithUnits(v, QUANTITIES.E.units)
  if (q === 'WL−WF') return `${formatNumber(v)} eV`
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
        // einzeilig: bei 1024 px mit offener Messung brach „p-Gebiet“ um und lag über der Bahn
        <button type="button" className="-mx-1 flex h-6 min-w-0 items-center gap-1 rounded-md px-1 text-left font-medium whitespace-nowrap hover:bg-accent">
          {/* ganz oder nur der Pfeil (der Knopf nennt die Wahl für Screenreader) */}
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

/**
 * Zeile über der Linse: die Linsen als Tabs, wenn sie ganz hineinpassen, sonst als Menü; dazu der
 * Hinweis und der Schatten. Gemessen wird eine unsichtbare Kopie der Tabs in einem Kasten ohne Größe:
 * so scrollt nichts und nichts ragt hinaus.
 */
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

/** Maßzeile: echte Weiten unter den Gebieten, berechnete wie im gezeigten Bild */
function Dimensions({ ui, state, frame, params, setParams }: { ui: SimUI<unknown>; state: unknown; frame: Frame; params: Params; setParams: SetParam }) {
  const z = frame.zones
  const items: { u0: number; u1: number; node: ReactNode; strong?: boolean }[] = []
  const len = (a: number) => formatWithUnits(a, QUANTITIES.w.units)
  // Weiten, die ein Griff ändert, lassen sich auch eintippen (in µm, mit Präfix: 500n)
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
        // ein Eingabefeld, kein abgeleiteter Wert: in der Textfarbe, nicht grau wie die Maßzeile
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
          {/* schmales Bauelement (breit, aber niedrig, mit Seitenleiste): nur das Feld, das Zeichen
              stieße an die Weite des Emitters */}
          {field('WB', 'W_B', '@max-[22rem]:hidden')}
          {/* schmal (Telefon) reicht der Platz über der Basis nur für das Feld */}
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
  // Jeder Wert steht mittig unter seinem Gebiet; ist es schmaler als er, rückt er so weit, dass sich
  // zwei Nachbarn nicht verdecken und keiner hinausragt (die Maßlinie bleibt am Gebiet)
  const row = useRef<HTMLDivElement>(null)
  const place = () => {
    const el = row.current
    if (!el) return
    const left = el.getBoundingClientRect().left
    const nodes = Array.from(el.children, (sp) => sp.firstElementChild as HTMLElement)
    const widths = nodes.map((n) => n.getBoundingClientRect().width)
    // aus dem Gebiet gerechnet, nicht aus der schon verschobenen Lage: sonst wanderte der Wert
    const home = Array.from(el.children, (sp, i) => {
      const r = sp.getBoundingClientRect()
      return r.left - left + (r.width - widths[i]) / 2
    })
    spread(home, widths, el.clientWidth, 4).forEach((x, i) => {
      nodes[i].style.left = Math.abs(x - home[i]) < 0.5 ? '' : `${x - home[i]}px`
    })
  }
  useLayoutEffect(place)
  // Weiten ändern sich auch ohne Rendern hier: Fenster, Schrift, ein geöffnetes Eingabefeld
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
          {/* verschoben über `left`: ein `translate` legte den Hinweis unter dem Feld hinter die nächste Zeile */}
          <span className="pointer-events-auto relative flex shrink-0">{it.node}</span>
        </span>
      ))}
    </div>
  )
}

/** Über dem Bauelement: Griffe, Lampe, Lesekopf, Effekt-Plakette */
function DeviceOverlay({
  ui,
  params,
  setParams,
  frame,
  readhead,
  setReadhead,
  setHover,
  caseTitle,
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
  extra?: ReactNode
}) {
  const sim = ui.sim
  const box = useRef<HTMLDivElement>(null)
  const uOf = (e: { clientX: number }) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return 0
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
  }
  // was gerade gezogen wird und von welchem Zeiger: ein zweiter Finger (der Handballen) zählt nicht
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
    // mit der Maus: Darüberfahren zeigt die Werte an der Stelle, auch beim Ziehen (sonst blieben sie,
    // wo man gedrückt hat)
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
      // geht der Zeiger verloren, ohne loszulassen, nähme das Bauelement sonst keinen neuen mehr an
      onLostPointerCapture={up}
      onPointerLeave={() => setHover(null)}
      role="group"
      tabIndex={0}
      aria-label={sim === 'mosfet' ? m.cutHint : lampU !== null && (params.light as number) > 0 ? `${m.readheadHint} ${m.lampHint}` : m.readheadHint}
      onKeyDown={(e) => {
        // Pfeiltasten auf einem Griff oder Wert darin gehören diesem; Alt+Pfeil ist der Schritt der
        // Anleitung, mit Strg oder ⌘ gehören sie dem Browser
        if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return
        const d = e.key === 'ArrowRight' ? 0.01 : e.key === 'ArrowLeft' ? -0.01 : 0
        if (!d) return
        e.preventDefault()
        // die ruhende Maus gibt die Anzeige ab: es gilt der Lesekopf, den die Taste bewegt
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
        className={cn('pointer-events-none absolute flex h-6 items-center gap-1.5 rounded-full border bg-background px-2.5 text-xs font-medium whitespace-nowrap', badge.bottom ? 'bottom-2' : 'top-2')}
        // mittig über der Stelle, aber ganz im Bauelement: % ist hier ihre eigene Breite, cqw die des Bauelements
        style={{ left: `${badgeAt}%`, transform: `translateX(clamp(8px - ${badgeAt}cqw, -50%, ${100 - badgeAt}cqw - 100% - 8px))` }}
      >
        <span className="size-2 rounded-full bg-red" />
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
            // der Knopf verschwindet mit dem Lesekopf: der Fokus bleibt am Bauelement, nicht am Seitenanfang
            box.current?.focus()
          }}
        />
      )}
      {lampU !== null && (params.light as number) > 0 && (
        <span aria-label={m.lamp} role="img" className="pointer-events-none absolute top-0 h-2 w-8 -translate-x-1/2 rounded-b-md bg-warning/70" style={{ left: `clamp(1rem, ${lampU * 100}%, 100% - 1rem)` }} />
      )}
      {ui.handles.filter((h) => !h.hidden?.(params)).map((h) => (
        <Handle key={h.key} ui={ui} h={h} params={params} setParams={setParams} frame={frame} />
      ))}
    </div>
  )
}

function Handle({ ui, h, params, setParams, frame }: { ui: SimUI<unknown>; h: SimUI<unknown>['handles'][number]; params: Params; setParams: SetParam; frame: Frame }) {
  const sp = spec(ui.sim, h.key)
  const z = frame.zones[h.edge]
  const u = ui.sim === 'mosfet' ? 1 - WELL : h.side === 'left' ? z?.u0 ?? 0 : z?.u1 ?? 1
  const start = useRef<{ id: number; x: number; pos: number; w: number } | null>(null)
  // nur der Zeiger, der den Griff gefasst hat, zieht ihn und lässt ihn los
  const own = (e: RPointerEvent) => start.current?.id === e.pointerId
  const v = params[h.key] as number
  const label = h.label()
  // Ein Griff am Rand des Bauelements (Emitter, p-Gebiet, Kollektor, n-Gebiet, Länge des Kristalls):
  // mit dem Finger eine breitere Fläche, ganz im Bauelement und vom Bildschirmrand weg, der Strich an
  // ihrer äußeren Seite. Dort nahm Safari ein Ziehen sonst als Wisch zurück oder vor im Verlauf.
  const outer = u < 0.01 ? 'left' : u > 0.99 ? 'right' : null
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
        'absolute top-1/2 h-11 w-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-sm after:absolute after:inset-y-0 after:left-1/2 after:w-1.5 after:-translate-x-1/2 after:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50',
        h.strong ? 'after:bg-foreground' : 'after:bg-ring',
        // Kontrastmodus: der Browser nimmt den Hintergrund weg, der Strich ist nur Hintergrund
        'forced-colors:after:bg-[CanvasText]',
        'pointer-coarse:w-11',
        outer === 'left' && 'pointer-coarse:translate-x-1 pointer-coarse:after:left-1.5',
        outer === 'right' && 'pointer-coarse:-translate-x-12 pointer-coarse:after:left-[calc(100%-0.375rem)]',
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
        const pos = Math.min(1, Math.max(0, s.pos + (e.clientX - s.x) / s.w))
        setParams({ [h.key]: sp.fromPos(pos) })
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
        // Alt+Pfeil ist der Schritt der Anleitung, mit Strg oder ⌘ gehören die Pfeile dem Browser
        if (e.altKey || e.ctrlKey || e.metaKey) return
        const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.02 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.02 : 0
        if (!d) return
        e.preventDefault()
        setParams({ [h.key]: sp.fromPos(Math.min(1, Math.max(0, sp.toPos(v) + d))) }, { commit: true })
      }}
    />
  )
}

/** Drähte des Stromkreises mit Punkten in technischer Stromrichtung */
function Wires({ ui, svgRef, base }: { ui: SimUI<unknown>; svgRef: React.RefObject<SVGSVGElement | null>; base: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [geo, setGeo] = useState<{ W: number; H: number; dev: [number, number]; src: [number, number] } | null>(null)
  useEffect(() => {
    const el = ref.current?.parentElement
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      const kids = Array.from(el.children) as HTMLElement[]
      // Zeilen: [Drähte, Kopf, Bauelement, Maße, Tabs, Linse, Zeit, Quellen]
      const dev = kids[2]?.getBoundingClientRect()
      const src = kids[7]?.getBoundingClientRect()
      if (!dev || !src) return
      setGeo({ W: r.width, H: r.height, dev: [dev.top - r.top, dev.bottom - r.top], src: [src.top - r.top, src.bottom - r.top] })
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])
  const paths: { d: string; flow: string }[] = []
  if (geo) {
    const { W, dev, src } = geo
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
      // Emitter (Source) links herunter zum Knoten zwischen den Quellen, Basis (Substrat) unten aus dem
      // Bauelement nach links und parallel herunter zur linken Quelle, Kollektor (Drain) rechts zur
      // rechten Quelle. Jeder Draht läuft so, wie sein Strom beim npn (nFET) fließt: in Basis und
      // Kollektor hinein, aus dem Emitter heraus und am Knoten auf beide Quellen verteilt (j_E = j_B + j_C)
      const sw = Math.min(360, (W - 48) / 2)
      const below = src[1] + 6
      const node = W / 2
      const bip = ui.sim === 'bipolar'
      const bx = bip ? 16 + base * (W - 32) : W / 2
      const [out, into, main] = bip ? ['jE', 'jB', 'jC'] : ['IS', 'IB', 'ID']
      paths.push({ d: `M16 ${yDev}H${x0}V${below}H${node}V${ySrc}`, flow: out })
      paths.push({ d: `M${node} ${ySrc}H${16 + sw}`, flow: into })
      paths.push({ d: `M${node} ${ySrc}H${W - 16 - sw}`, flow: main })
      paths.push({ d: `M16 ${ySrc}H${x0 + 7}V${dev[1] + 12}H${bx}V${dev[1]}`, flow: into })
      paths.push({ d: `M${W - 16} ${ySrc}H${x1}V${yDev}H${W - 16}`, flow: main })
      if (ui.sim === 'mosfet') paths.push({ d: `M${W / 2} ${dev[0] - 12}V${dev[0] + 24}`, flow: 'none' })
    }
  }
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0">
      {geo && (
        // Der Draht der Source (des Emitters) läuft unter den Quellen zum Knoten, also unterhalb der
        // Fläche, im Abstand zum Rand der Werkbank: nicht abschneiden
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

/** Was im Bauelement zusätzlich steht: Wellenlänge des Leuchtens, Maßpfeil L_n, Feld im Oxid */
function DeviceExtras({ ui, state, frame, fading }: { ui: SimUI<unknown>; state: unknown; frame: Frame; /** ein neues Bauelement blendet ein */ fading: boolean }) {
  if (ui.sim === 'junction') {
    const s = state as JunctionState
    const direct = s.params.material === 'GaAs' || s.params.material === 'GaN'
    // solange das Leuchten zu sehen ist, wie im Bild; beim Überblenden gilt gleich das neue Bauelement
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
    const z = frame.zones[2]
    return (
      <span className="group/ln absolute bottom-0 h-5" style={{ left: `${z.u0 * 100}%`, width: `${Math.max(4, (z.u1 - z.u0) * 100)}%` }}>
        {/* unsichtbar statt ausgeblendet: so erreicht die Tastatur den Wert, beim Fokus erscheint er */}
        <span className="pointer-events-none absolute bottom-5 left-0 rounded-sm border bg-background px-1.5 text-xs whitespace-nowrap opacity-0 group-focus-within/ln:pointer-events-auto group-focus-within/ln:opacity-100 group-hover/ln:pointer-events-auto group-hover/ln:opacity-100">
          <Computed formula="LB" quantity="Ln" value={s.LB}>
            <Tex math={s.params.type === 'npn' ? 'L_n' : 'L_p'} /> = {formatWithUnits(s.LB, QUANTITIES.Ln.units)}
          </Computed>
        </span>
      </span>
    )
  }
  if (ui.sim === 'mosfet') {
    return (
      // in einem sehr niedrigen Bauelement (Telefon quer mit der Karte der Anleitung) läge sie auf der Effekt-Plakette
      <span className="absolute top-1 left-1/2 -translate-x-1/2 [@container(height<4rem)]:hidden rounded-full border bg-background px-2 py-0.5 font-mono text-xs whitespace-nowrap">
        <Tex math="E_{ox}" /> <Computed formula="Eox" quantity="Eox" value={Math.abs(frame.scalars.Eox)} result={Math.abs((state as { Eox: number }).Eox)} />
      </span>
    )
  }
  return null
}
