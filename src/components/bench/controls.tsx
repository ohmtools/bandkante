import { ChevronDown, Gauge, Lamp, Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'

import { Computed, fmtQ, ValueField } from '@/components/bench/fields'
import { Fit } from '@/components/fit'
import { Track, type Mark } from '@/components/bench/track'
import { Popup, PopupItem } from '@/components/ohmtools/popup'
import { Tex } from '@/components/tex'
import { Button } from '@/components/ui/button'
import { m } from '@/i18n'
import { cv, type Constants, type Material } from '@/lib/constants'
import { formatNumber, formatPrefixed, formatTrim, formatWithUnits } from '@/lib/format'
import { fieldUnit, spec, type ParamSpec } from '@/lib/params'
import { QUANTITIES, shownQuantity, type QuantityKey } from '@/lib/quantities'
import type { Sim } from '@/lib/sims'
import { nearestStep, PARTICLE_FACTORS, SLOW_STEPS, STEP_SIZES, type Tempo } from '@/lib/tempo'
import { cn } from '@/lib/utils'
import type { MarkSpec, Params } from '@/sims/types'


/** Wert eines Parameters für die Anzeige, immer mit Einheit; „ohne“ bei 0 */
export function paramText(sp: ParamSpec, v: number, sign = 1): string {
  if (sp.kind === 'logOff' && v === 0) return m.none
  if (sp.key === 'light') return `${formatTrim(Math.round(v * 100))} %`
  if (sp.key === 'hnu') return `${formatNumber(v)} eV`
  if (sp.key === 'T') return `${formatTrim(Math.round(v))} K`
  return formatWithUnits(sign * v, QUANTITIES[sp.quantity].units)
}

export type SetParam = (patch: Params, opts?: { commit?: boolean }) => void

/** Regler mit Name, Formelzeichen und Wertfeld; die Bahn darunter */
/** Farbfeld eines Gebiets: n blau (Elektronen), p orange (Löcher), wie im Bauelement */
export function Swatch({ kind }: { kind: 'n' | 'p' }) {
  return (
    <span
      aria-hidden
      className={cn('size-2.5 shrink-0 rounded-[3px] border-[1.5px] forced-color-adjust-none', kind === 'n' ? 'border-kind-ue-border bg-kind-ue' : 'border-kind-pr-border bg-kind-pr')}
    />
  )
}

export function ParamSlider({
  sim,
  k,
  params,
  setParams,
  constants,
  label,
  marks = [],
  sign = 1,
  compact = false,
  title,
  swatch,
  centered = false,
  className,
}: {
  sim: Sim
  k: string
  params: Params
  setParams: SetParam
  constants: Constants
  label: string
  /** Statt des Namens als Text, z. B. ein Menü */
  title?: ReactNode
  /** Farbfeld des Gebiets vor dem Titel */
  swatch?: 'n' | 'p'
  /** Name, Formelzeichen und Wert mittig über der Bahn (Quellen) */
  centered?: boolean
  marks?: MarkSpec[]
  sign?: number
  compact?: boolean
  className?: string
}) {
  const sp = spec(sim, k)
  const mat = params.material as Material | undefined
  const v = params[k] as number
  const pos = sp.toPos(v, constants, mat)
  const fu = fieldUnit(sp)
  const voltage = sp.kind === 'voltage'
  const vmin = voltage ? sp.fromPos(0, constants, mat) : (sp.low ?? sp.min)
  const vmax = sp.fromPos(1, constants, mat)
  const trackMarks: Mark[] = marks.map((mk) => ({
    pos: sp.toPos(mk.at, constants, mat),
    name: mk.label,
    label: m.markGoTo(mk.label),
    onSelect: () => setParams({ [k]: mk.at }, { commit: true }),
  }))
  // n-Substrat des pFET heißt N_D (Gegenstück der Größe)
  const q = QUANTITIES[shownQuantity(sp.quantity, params.type === 'pnp' || params.type === 'pfet')]
  return (
    // Der Name steht ganz da oder gar nicht (Fit); das Wertfeld trägt ihn für Screenreader. Ist die
    // Spalte sehr schmal, weicht mit Farbfeld (das das Gebiet nennt) auch das Zeichen. Ein Menü im
    // Namen bleibt als Pfeil.
    <div className={cn('@container flex min-w-0 flex-col', className)}>
      <div className={cn('flex h-6 items-center gap-2', centered ? 'justify-center' : 'justify-between')}>
        {!compact && (
          <span className={cn('flex min-w-0 items-center gap-2', !title && !swatch && '@max-[9.5rem]:hidden')}>
            {swatch && <Swatch kind={swatch} />}
            {title ?? <Fit texts={[label]} className="font-medium" />}
          </span>
        )}
        <span className="flex shrink-0 items-center gap-1.5">
          <span className={cn('font-math text-sm', swatch && '@max-[9.5rem]:hidden')}>
            <Tex math={q.tex} />
          </span>
          <ValueField
            value={v}
            display={paramText(sp, v, sign)}
            label={label}
            min={voltage ? Math.min(vmin, vmax) : vmin}
            max={vmax}
            allowZero={sp.kind === 'logOff'}
            unit={fu.unit}
            toInternal={(x) => (sign * x) * fu.factor}
            fromInternal={(x) => (sign * x) / fu.factor}
            onChange={(x) => setParams({ [k]: x }, { commit: true })}
          />
        </span>
      </div>
      <Track
        pos={pos}
        zero={voltage ? 0.5 : 0}
        marks={trackMarks}
        label={label}
        valueText={paramText(sp, v, sign)}
        step={sp.step}
        offEnd={sp.low !== undefined ? sp.toPos(sp.low) : undefined}
        onChange={(p) => setParams({ [k]: sp.fromPos(p, constants, mat) })}
        onCommit={() => setParams({}, { commit: true })}
      />
    </div>
  )
}

/** Thermometer: senkrechter Regler, Anzeige in K und °C; quer als waagrechter Regler */
export function Thermometer({
  sim,
  params,
  setParams,
  marks,
  horizontal = false,
}: {
  sim: Sim
  params: Params
  setParams: SetParam
  marks: MarkSpec[]
  horizontal?: boolean
}) {
  const sp = spec(sim, 'T')
  const T = params.T as number
  const pos = sp.toPos(T)
  const trackMarks: Mark[] = marks.map((mk) => ({ pos: sp.toPos(mk.at), name: mk.label, label: m.markGoTo(mk.label), onSelect: () => setParams({ T: mk.at }, { commit: true }) }))
  const field = (
    <ValueField
      value={T}
      display={`${formatTrim(Math.round(T))} K`}
      label={m.temperature}
      min={sp.min}
      max={sp.max}
      unit="K"
      onChange={(x) => setParams({ T: x }, { commit: true })}
    />
  )
  const celsius = <span className="font-mono text-xs text-muted-foreground">{formatTrim(Math.round(T - 273.15))} °C</span>
  if (horizontal) {
    return (
      <div className="@container flex min-w-0 flex-1 flex-col">
        <div className="flex h-6 items-center justify-between gap-2">
          <span className="font-medium">{m.temperature}</span>
          <span className="flex items-center gap-2">
            {/* sehr schmal (iPad geteilt, hochkant) reicht der Platz nur für Name und Feld */}
            <span className="@max-[11rem]:hidden">{celsius}</span>
            {field}
          </span>
        </div>
        <Track pos={pos} marks={trackMarks} label={m.temperature} valueText={`${Math.round(T)} K`} step={sp.step} onChange={(p) => setParams({ T: sp.fromPos(p) })} onCommit={() => setParams({}, { commit: true })} />
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center">
      <span className="h-6 text-xs leading-6 text-muted-foreground">{m.temperature}</span>
      {field}
      <span className="mt-1">{celsius}</span>
      <div className="relative mt-3 flex min-h-24 w-full flex-1 justify-center">
        <div aria-hidden className="absolute top-0 bottom-0 left-1/2 w-3 -translate-x-1/2 rounded-full border border-ring bg-muted" />
        <Track
          vertical
          pos={pos}
          marks={trackMarks}
          label={m.temperature}
          valueText={`${Math.round(T)} K`}
          step={sp.step}
          onChange={(p) => setParams({ T: sp.fromPos(p) })}
          onCommit={() => setParams({}, { commit: true })}
        />
        <span aria-hidden className="absolute top-[-4px] left-[calc(50%+16px)] font-mono text-xs text-muted-foreground">
          {formatTrim(sp.max)}
        </span>
        <span aria-hidden className="absolute bottom-[-4px] left-[calc(50%+16px)] font-mono text-xs text-muted-foreground">
          {formatTrim(sp.min)}
        </span>
      </div>
      <div aria-hidden className="mt-1 size-7 shrink-0 rounded-full bg-foreground forced-colors:bg-[CanvasText]" />
    </div>
  )
}

/** Kachel unter dem Thermometer (mindestens 44 px hoch); mit `Fit` als Name braucht sie `aria-label` */
export function Tile({ value, label, onClick, ...rest }: { value: ReactNode; label: ReactNode; onClick?: () => void } & Record<string, unknown>) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...rest}
      className="flex h-14 w-full min-w-[84px] flex-col items-center justify-center rounded-md border px-1 hover:bg-accent"
    >
      <span className="font-medium whitespace-nowrap">{value}</span>
      <span className="max-w-full text-xs whitespace-nowrap text-muted-foreground">{label}</span>
    </button>
  )
}

export function MaterialTile({ sim, params, setParams }: { sim: Sim; params: Params; setParams: SetParam }) {
  const choices = spec(sim, 'material').choices ?? []
  const label = (x: string) => (x === 'SiO2' ? 'SiO₂' : x)
  return (
    <Popup kind="menu" title={m.materialChoose} checks align="start" trigger={<Tile value={label(params.material as string)} label={m.material} aria-label={`${label(params.material as string)} ${m.material}, ${m.materialChoose}`} />}>
      {choices.map((c) => (
        <PopupItem key={c} checked={params.material === c} onSelect={() => setParams({ material: c }, { commit: true })}>
          {label(c)}
        </PopupItem>
      ))}
    </Popup>
  )
}

export function LifetimeTile({ sim, params, setParams, constants }: { sim: Sim; params: Params; setParams: SetParam; constants: Constants }) {
  const tau0 = params.tau0 as number
  return (
    <Popup
      kind="popover"
      title={m.recombinationCentres}
      align="start"
      side="right"
      titleHidden
      className="compact:w-72"
      trigger={<Tile value={<span className="font-mono text-xs">{fmtQ(tau0, 'tau0')}</span>} label={m.lifetime} aria-label={`${fmtQ(tau0, 'tau0')} ${m.lifetime}, ${m.recombinationCentres}`} />}
    >
      <div className="flex flex-col gap-2">
        <span className="font-semibold">{m.recombinationCentres}</span>
        <ParamSlider sim={sim} k="tau0" params={params} setParams={setParams} constants={constants} label={m.lifetime} />
        <p className="text-xs text-muted-foreground">{m.lifetimeHint}</p>
      </div>
    </Popup>
  )
}

export function ChannelTile({ params, setParams, constants }: { params: Params; setParams: SetParam; constants: Constants }) {
  const NK = params.NK as number
  return (
    // Die Dichte bricht vor der Einheit um, und der Name weicht dem kurzen: beide ragten aus der Kachel
    <Popup
      kind="popover"
      title={m.channelDoping}
      align="start"
      side="right"
      titleHidden
      className="compact:w-72"
      trigger={<Tile value={<span className="block text-center font-mono text-xs whitespace-normal">{NK > 0 ? fmtQ(NK, 'NK') : m.none}</span>} label={<Fit texts={[m.channelDoping, m.channelShort]} className="w-full justify-center justify-items-center" />} aria-label={`${NK > 0 ? fmtQ(NK, 'NK') : m.none} ${m.channelDoping}`} />}
    >
      <div className="flex flex-col gap-2">
        <span className="font-semibold">{m.channelDoping}</span>
        <ParamSlider sim="mosfet" k="NK" params={params} setParams={setParams} constants={constants} label={m.channelDoping} />
        <p className="text-xs text-muted-foreground">{m.channelDopingHint}</p>
      </div>
    </Popup>
  )
}

/** Lampe: Regler für die Stärke; Tippen auf die Lampe öffnet die Photonenenergie */
export function LampControl({ sim, params, setParams, constants }: { sim: Sim; params: Params; setParams: SetParam; constants: Constants }) {
  const mat = params.material as Material
  const Wg = cv(constants, 'Wg', mat)
  const direct = mat === 'GaAs' || mat === 'GaN' || mat === 'AlN'
  return (
    // schmal (1024 px mit offener Landkarte) bleibt vom Namen nur die Lampe, sonst stieße das Feld an
    // den Regler rechts daneben
    <div className="@container flex min-w-0 flex-col">
      <div className="flex h-6 items-center justify-between gap-2">
        <Popup
          kind="popover"
          title={m.photonEnergy}
          align="center"
          titleHidden
          className="compact:w-80"
          trigger={
            <button type="button" className="-ml-1 flex items-center gap-1 rounded-md px-1 font-medium hover:bg-accent" aria-label={`${m.light}, ${m.photonEnergy}`}>
              <Lamp className="size-4" />
              <span className="@max-[8.5rem]:sr-only">{m.light}</span>
              <ChevronDown className="size-3 text-muted-foreground @max-[8.5rem]:hidden" />
            </button>
          }
        >
          <div className="flex flex-col gap-3">
            <span className="font-semibold">{m.photonEnergy}</span>
            <ParamSlider sim={sim} k="hnu" params={params} setParams={setParams} constants={constants} label={m.photonEnergy} />
            <GapSketch direct={direct} Wg={Wg} hnu={params.hnu as number} />
            <p className="text-xs text-muted-foreground">{m.photonHint(direct)}</p>
          </div>
        </Popup>
        <ValueField
          value={params.light as number}
          display={`${formatTrim(Math.round((params.light as number) * 100))} %`}
          label={m.light}
          min={0}
          max={1}
          unit="%"
          toInternal={(x) => x / 100}
          fromInternal={(x) => x * 100}
          onChange={(x) => setParams({ light: x }, { commit: true })}
        />
      </div>
      <Track
        pos={params.light as number}
        label={m.light}
        valueText={`${Math.round((params.light as number) * 100)} %`}
        onChange={(p) => setParams({ light: spec(sim, 'light').fromPos(p) })}
        onCommit={() => setParams({}, { commit: true })}
      />
    </div>
  )
}

/** Kleines Bild W(k): direkt senkrecht, indirekt nur mit Phonon (Zusatz Bandlücke S. 8) */
function GapSketch({ direct, Wg, hnu }: { direct: boolean; Wg: number; hnu: number }) {
  const ok = hnu >= Wg
  return (
    <svg viewBox="0 0 160 70" className="h-20 w-full" aria-hidden>
      <path d="M20 58 Q50 30 80 58 Q110 30 140 58" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
      <path d={direct ? 'M40 14 Q80 34 120 14' : 'M60 22 Q100 2 140 22'} fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d={direct ? 'M80 52 L80 26' : 'M80 52 L80 30'} stroke="var(--warning)" strokeWidth="2" strokeDasharray={ok ? undefined : '3 3'} />
      {!direct && <path d="M80 30 L120 13" stroke="var(--warning)" strokeWidth="1.5" strokeDasharray="2 3" />}
      <text x="4" y="66" className="fill-current font-mono text-[9px]">k</text>
    </svg>
  )
}

/** Quelle im Stromkreis: Pille mit Name, Wert, Regler, Skala und Polung an beiden Enden */
export function Source({
  sim,
  k,
  params,
  setParams,
  constants,
  label,
  marks = [],
  sign = 1,
  plusRight = false,
  ticks,
  className,
}: {
  sim: Sim
  k: string
  params: Params
  setParams: SetParam
  constants: Constants
  label: string
  marks?: MarkSpec[]
  sign?: number
  /** positiv heißt Plus am rechten Ende: U_CE und U_DS, deren rechtes Ende am Kollektor (Drain) hängt */
  plusRight?: boolean
  ticks: string[]
  className?: string
}) {
  const v = (params[k] as number) * sign
  const plusLeft = plusRight ? v < 0 : v >= 0
  return (
    <div className={cn('grid h-[72px] grid-cols-[16px_1fr_16px] items-center gap-x-2 rounded-lg border border-ring bg-background px-3 py-1', className)}>
      <span aria-hidden className="text-center font-mono text-base font-semibold">{plusLeft ? '+' : '−'}</span>
      <div className="flex min-w-0 flex-col">
        <ParamSlider sim={sim} k={k} params={params} setParams={setParams} constants={constants} label={label} marks={marks} sign={sign} centered />
        <div aria-hidden className="flex justify-between font-mono text-[11px] leading-3 text-muted-foreground">
          {ticks.map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>
      </div>
      <span aria-hidden className="text-center font-mono text-base font-semibold">{plusLeft ? '−' : '+'}</span>
    </div>
  )
}

/** Plakette auf dem Draht: Strom (oder σ) mit Formel */
export function Badge({ prefix, quantity, formula, value, result }: { prefix: string; quantity: QuantityKey; formula: string; value: number; result?: number }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-ring bg-background px-2.5 font-mono text-xs whitespace-nowrap">
      <Tex math={prefix} />
      <Computed formula={formula} quantity={quantity} value={value} result={result} className="leading-4" />
    </span>
  )
}

/** Schritt zurück, Pause, Schritt vor und der Knopf „Zeitlupe 1 : 50 000“ mit dem Popover */
export function TimeBar({
  paused,
  onPause,
  onStep,
  tempo,
  setTempo,
  resetTempo,
  isDefault,
  realTime,
  tauMain,
  place = 'bench',
  level = 0,
}: {
  /**
   * header: im Header (breit, quer); top: oben in der Werkbank (iPad hochkant); phone: in der ersten
   * Zeile der Werkbank neben dem Aufbau, die Schritte mittig und die Geschwindigkeit rechts (die Gruppe
   * fügt sich in die Zeile ein); alle mit dem Popover nach unten. bench: über den Quellen
   */
  place?: 'header' | 'top' | 'bench' | 'phone'
  /** wie knapp (`TimeLevel`): 1 Geschwindigkeit nur mit dem Verhältnis, 2 auch ohne Schritte (im Popover) */
  level?: 0 | 1 | 2
  paused: boolean
  onPause: () => void
  onStep: (dir: 1 | -1) => void
  tempo: Tempo
  setTempo: (t: Partial<Tempo>) => void
  resetTempo: () => void
  isDefault: boolean
  /** echte Zeit des laufenden Vorgangs oder null */
  realTime: number | null
  tauMain: number
}) {
  const ratio = tempo.slow === 1 ? m.realTime : `1 : ${formatPrefixed(tempo.slow)}`
  // Nur das Verhältnis, ohne „Zeitlupe“; läuft ein Vorgang, dazu seine echte Zeit
  // Wo der Platz knapp ist, weichen zuerst Tacho und Pfeil, dann die Schritte (ins Popover); gemessen von
  // dem, der sie setzt (`timeWidths`, `pickTimeLevel`), nicht an festen Breiten
  const steps = level < 2
  const down = place !== 'bench'
  const time = (place === 'header' || place === 'bench') && realTime !== null && realTime > 0 ? fmtQ(realTime, 'tau') : null
  // Halten wiederholt den Schritt. Der Zeitgeber steht in einem Ref: jeder Schritt rendert neu, ein
  // Zeitgeber im Closure ließe sich danach nicht mehr anhalten.
  const timer = useRef(0)
  const stepRef = useRef(onStep)
  useLayoutEffect(() => {
    stepRef.current = onStep
  })
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const hold = (dir: 1 | -1) => {
    const stop = () => window.clearTimeout(timer.current)
    const start = (e: PointerEvent) => {
      if (e.button !== 0) return
      stop()
      stepRef.current(dir)
      timer.current = window.setTimeout(function rep() {
        stepRef.current(dir)
        timer.current = window.setTimeout(rep, 90)
      }, 420)
    }
    return {
      onPointerDown: start,
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
      // Tastatur und Bildschirmleser lösen einen Klick ohne Zeiger aus (detail 0)
      onClick: (e: MouseEvent) => {
        if (e.detail === 0) stepRef.current(dir)
      },
    }
  }
  return (
    <div className={cn('flex items-center gap-1', place === 'phone' && 'contents')} role="group" aria-label={m.speed}>
      <div className="flex items-center gap-1">
      {steps && (
        <Button variant="ghost" size="icon" aria-label={m.stepBack} {...hold(-1)}>
          <StepBack />
        </Button>
      )}
      <Button variant="ghost" size="icon" aria-label={paused ? m.play : m.pause} onClick={onPause} data-time-pause>
        {paused ? <Play /> : <Pause />}
      </Button>
      {steps && (
        <Button variant="ghost" size="icon" aria-label={m.stepForward} {...hold(1)}>
          <StepForward />
        </Button>
      )}
      </div>
      <Popup
        kind="popover"
        title={m.speed}
        side={down ? 'bottom' : 'top'}
        align={down ? 'end' : 'center'}
        titleHidden
        className="compact:w-[min(36rem,calc(100vw-2rem))]"
        trigger={
          <Button variant="outline" size="sm" className="gap-1.5 font-mono text-xs tabular-nums" data-time-speed aria-label={`${m.speed}: ${ratio}${time ? `, ${time}` : ''}${paused ? `, ${m.paused}` : ''}`}>
            {level === 0 && <Gauge aria-hidden data-time-trim />}
            {ratio}
            {time && <span className={cn('text-muted-foreground', place === 'header' && 'hidden min-[1440px]:inline')}>· {time}</span>}
            {level === 0 && <ChevronDown aria-hidden data-time-trim className="text-muted-foreground" />}
          </Button>
        }
      >
        <SpeedPanel tempo={tempo} setTempo={setTempo} reset={resetTempo} isDefault={isDefault} tauMain={tauMain} onStep={steps ? undefined : onStep} />
      </Popup>
    </div>
  )
}

/**
 * Stelle eines Werts auf einer Bahn mit Stufen: auf einer Stufe genau dort, dazwischen (ein
 * eingetippter Wert) logarithmisch zwischen den beiden Nachbarn
 */
function stepPos(steps: readonly number[], v: number) {
  const n = steps.length - 1
  for (let i = 0; i < n; i++) {
    const a = steps[i]
    const b = steps[i + 1]
    if ((v - a) * (v - b) <= 0) return (i + Math.log(v / a) / Math.log(b / a)) / n
  }
  return steps.indexOf(nearestStep(steps, v)) / n
}

function SpeedPanel({
  tempo,
  setTempo,
  reset,
  isDefault,
  tauMain,
  onStep,
}: {
  tempo: Tempo
  setTempo: (t: Partial<Tempo>) => void
  reset: () => void
  isDefault: boolean
  tauMain: number
  /** Einzelschritte auch hier, wenn der Header sie bei knapper Breite ausblendet */
  onStep?: (dir: 1 | -1) => void
}) {
  // Zeitlupe als Exponent (1 : 10¹³ … 1 : 1), in Stufen 1, 2, 5; links die stärkste Dehnung
  const slowSteps = [...SLOW_STEPS].reverse()
  const realPerSecond = 1 / tempo.slow
  const process = 3 * tauMain * tempo.slow
  const stepReal = tempo.step / tempo.slow
  const [, force] = useState(0)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-6 items-center justify-between">
        <span className="text-base font-semibold">{m.speed}</span>
        {!isDefault && (
          <Button variant="ghost" size="icon" aria-label={m.speedReset} onClick={() => { reset(); force((x) => x + 1) }}>
            <RotateCcw />
          </Button>
        )}
      </div>
      <div className="grid gap-x-8 gap-y-4 compact:grid-cols-2">
        <div>
          <div className="mb-1 flex h-6 items-center justify-between">
            <span>{m.slowMotion}</span>
            <span className="flex items-center gap-1.5 font-mono text-xs">
              1 :
              <ValueField
                value={tempo.slow}
                display={formatPrefixed(tempo.slow)}
                label={m.slowMotion}
                min={SLOW_STEPS[0]}
                max={SLOW_STEPS[SLOW_STEPS.length - 1]}
                onChange={(x) => setTempo({ slow: x, auto: false })}
                // Tippen schaltet das automatische Anpassen aus, Esc stellt auch das wieder her
                onCancel={() => setTempo({ slow: tempo.slow, auto: tempo.auto })}
              />
            </span>
          </div>
          <Track
            pos={stepPos(slowSteps, tempo.slow)}
            label={m.slowMotion}
            valueText={tempo.slow === 1 ? m.realTime : `1 : ${formatPrefixed(tempo.slow)}`}
            step={1 / (slowSteps.length - 1)}
            stepped
            onChange={(p) => setTempo({ slow: slowSteps[Math.round(p * (slowSteps.length - 1))], auto: false })}
          />
          <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground *:whitespace-nowrap">
            <span>{m.oneSecondHere(fmtQ(realPerSecond, 'tau'))}</span>
            <span>{m.processTakes(`${formatNumber(process)} s`)}</span>
          </div>
        </div>
        <div>
          <div className="mb-1 flex h-6 items-center justify-between">
            <span>{m.stepSize}</span>
            <span className="flex items-center gap-1">
              {/* eingetippt wird die echte Zeit eines Schritts, wie sie dasteht (25p, 3e-11) */}
              <ValueField
                value={tempo.step}
                display={fmtQ(stepReal, 'tau')}
                label={m.stepSize}
                min={STEP_SIZES[0]}
                max={STEP_SIZES[STEP_SIZES.length - 1]}
                unit="s"
                toInternal={(x) => x * tempo.slow}
                fromInternal={(x) => x / tempo.slow}
                onChange={(x) => setTempo({ step: x })}
              />
              {onStep && (
                <>
                  <Button variant="ghost" size="icon-sm" aria-label={m.stepBack} onClick={() => onStep(-1)}>
                    <StepBack />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={m.stepForward} onClick={() => onStep(1)}>
                    <StepForward />
                  </Button>
                </>
              )}
            </span>
          </div>
          <Track
            pos={stepPos(STEP_SIZES, tempo.step)}
            label={m.stepSize}
            valueText={`${formatTrim(tempo.step)} s`}
            step={1 / (STEP_SIZES.length - 1)}
            stepped
            onChange={(p) => setTempo({ step: STEP_SIZES[Math.round(p * (STEP_SIZES.length - 1))] })}
          />
          <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground *:whitespace-nowrap">
            <span>{m.inRealTime}</span>
            <span>{m.here(`${formatTrim(tempo.step)} s`)}</span>
          </div>
        </div>
        <div>
          <div className="mb-1 flex h-6 items-center justify-between">
            <span>{m.particlesAndCurrents}</span>
            <ValueField
              value={tempo.particles}
              display={`${formatTrim(tempo.particles)}×`}
              label={m.particlesAndCurrents}
              min={PARTICLE_FACTORS[0]}
              max={PARTICLE_FACTORS[PARTICLE_FACTORS.length - 1]}
              onChange={(x) => setTempo({ particles: x })}
            />
          </div>
          <Track
            pos={stepPos(PARTICLE_FACTORS, tempo.particles)}
            label={m.particlesAndCurrents}
            valueText={`${formatTrim(tempo.particles)}×`}
            step={1 / (PARTICLE_FACTORS.length - 1)}
            stepped
            onChange={(p) => setTempo({ particles: PARTICLE_FACTORS[Math.round(p * (PARTICLE_FACTORS.length - 1))] })}
          />
          <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground *:whitespace-nowrap">
            <span>{m.calmer}</span>
            <span>{m.faster}</span>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={tempo.auto}
          onClick={() => setTempo({ auto: !tempo.auto })}
          className="flex items-start justify-between gap-4 text-left"
        >
          <span className="leading-6">
            {m.autoAdjust}
            <span className="mt-1 block text-xs text-muted-foreground">{m.autoAdjustHint}</span>
          </span>
          <span aria-hidden className={cn('mt-0.5 flex h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors forced-colors:border forced-colors:p-px', tempo.auto ? 'justify-end bg-foreground' : 'justify-start bg-input')}>
            <span className="size-4 rounded-full bg-background forced-colors:bg-[CanvasText]" />
          </span>
        </button>
      </div>
      <p className="text-xs text-muted-foreground">{m.notToScaleSpeed}</p>
    </div>
  )
}
