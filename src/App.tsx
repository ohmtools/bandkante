import { AlertTriangle, BookOpen, ChartLine, Info, Map as MapIcon, Settings2, SlidersHorizontal, Sigma } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { SimRoot, type SimRuntime } from '@/components/bench/sim-root'
import { BrandName, Logo } from '@/components/brand'
import { ConstantsSettings } from '@/components/constants-settings'
import { GuidePanel } from '@/components/guide'
import { MapPanel } from '@/components/map'
import { MeasurementPanel } from '@/components/measurement'
import { AppShell } from '@/components/ohmtools/app-shell'
import { Area, type AreaSection } from '@/components/ohmtools/area'
import { Panel } from '@/components/ohmtools/panel'
import { useArea, usePanels } from '@/lib/ohmtools/open-state'
import { languageName } from '@/components/ohmtools/settings'
import { Views } from '@/components/ohmtools/views'
import { PresetMenu } from '@/components/presets'
import { PwaPrompt } from '@/components/pwa-prompt'
import { AboutSettings, GeneralSettings } from '@/components/settings'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useInstallPrompt } from '@/hooks/use-install-prompt'
import { getLocale, m } from '@/i18n'
import { modelWarnings } from '@/lib/checks'
import { DEFAULTS, changed, sameChanges, validChanges, valueWarnings, withChanges, type Constants } from '@/lib/constants'
import { SHORT_QUERY, useMedia, useStep } from '@/lib/ohmtools/steps'
import { toast } from '@/lib/ohmtools/toast'
import { SIMS, type Sim } from '@/lib/sims'
import { isRecord, load, onOtherTab, save, tabStore } from '@/lib/storage'
import { DEFAULT_TEMPO, isDefaultTempo, type Tempo } from '@/lib/tempo'
import { fromHash, toHash, validParams } from '@/lib/url'
import { restrict, sanitize, violatedLimits } from '@/lib/limits'
import { readShadows, type Shadow } from '@/lib/shadows'
import { APP_SLUG } from '@/lib/app'
import { headerRoom, PANEL_WIDTHS, pickTimeLevel, timeWidths, type TimeLevel } from '@/lib/layout'
import { cn } from '@/lib/utils'
import { bipolarUI } from '@/sims/bipolar'
import { crystalUI } from '@/sims/crystal'
import { junctionUI } from '@/sims/junction'
import { mosfetUI } from '@/sims/mosfet'
import type { Params, SimUI } from '@/sims/types'

export const UIS: Record<Sim, SimUI<unknown>> = {
  crystal: crystalUI as SimUI<unknown>,
  junction: junctionUI as SimUI<unknown>,
  bipolar: bipolarUI as SimUI<unknown>,
  mosfet: mosfetUI as SimUI<unknown>,
}

const INITIALS = Object.fromEntries(SIMS.map((s) => [s, UIS[s].initial])) as Record<Sim, Params>

// Was auf dem Gerät gemerkt ist: beim Start gelesen und wenn ein anderer Tab es ändert
const loadConstants = () => validChanges(load<Record<string, unknown>>('constants', {}, isRecord))
const loadShadows = () => {
  const st = load<Record<string, unknown>>('shadows', {}, isRecord)
  return Object.fromEntries(SIMS.map((s) => [s, readShadows(s, st[s], INITIALS[s])])) as Record<Sim, Shadow[]>
}

type PanelKey = 'measure' | 'map' | 'guide'

/** Knopf im Header; wächst auf dem Telefon nicht mit der Schrift, sonst ragten die letzten hinaus */
function HeaderButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn('size-[min(2.5rem,40px)] compact:size-9', pressed && 'bg-accent')}
            onClick={onClick}
            aria-label={label}
            aria-pressed={pressed}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

const SIM_LABEL: Record<Sim, () => string> = {
  crystal: () => m.simCrystal,
  junction: () => m.simJunction,
  bipolar: () => m.simBipolar,
  mosfet: () => m.simMosfet,
}

const SIM_SHORT: Record<Sim, () => string> = {
  crystal: () => m.simCrystalShort,
  junction: () => m.simJunctionShort,
  bipolar: () => m.simBipolarShort,
  mosfet: () => m.simMosfet,
}

// Gemerktes Tempo nur in den Bereichen der Regler: eine Zeitlupe von 0 teilte die Uhr durch 0
const inRange = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi
const isTempo = (v: unknown): v is Tempo =>
  isRecord(v) && inRange(v.slow, 1, 1e13) && inRange(v.step, 0.01, 1) && inRange(v.particles, 0.25, 4) && typeof v.auto === 'boolean'

/**
 * Wie knapp die Zeitsteuerung im Header steht (`TimeLevel`): alles, die Geschwindigkeit nur mit dem
 * Verhältnis, ohne Schritte (dann im Popover), gemessen an dem, was die eine Zeile neben Logo, Tabs und
 * Knöpfen übrig lässt. Quer (niedrig) weicht zuerst der Name neben dem Logo (BrandName); hält die Zeile
 * sie dann nicht samt ihren Schritten (ein iPhone Pro quer), steht sie oben in der Werkbank neben dem
 * Aufbau (3), wo sie mehr Platz hat.
 */
function useHeaderTimeLevel(slot: HTMLElement | null, active: boolean, short: boolean): TimeLevel {
  const [level, setLevel] = useState<TimeLevel>(0)
  useLayoutEffect(() => {
    const actions = slot?.parentElement
    const row = actions?.parentElement
    const brand = row?.firstElementChild as HTMLElement | null | undefined
    if (!active || !slot || !actions || !row || !brand) return
    const measure = () => {
      const widths = timeWidths()
      if (!widths) return
      const st = getComputedStyle(row)
      const gap = parseFloat(st.columnGap) || 0
      const inner = parseFloat(getComputedStyle(actions).columnGap) || 0
      const content = row.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight)
      // Quer gibt der Name nach, sonst behält die Marke ihre Breite (die Shell bricht dort die Tabs um)
      const brandWidth = short ? (brand.firstElementChild?.getBoundingClientRect().width ?? 0) : brand.offsetWidth
      // die Tabs mit dem Strich davor, auch wenn die Shell sie gerade in eine zweite Zeile gesetzt hat
      // (`offsetWidth`: in `scrollWidth` zählte der gleitende Balken der Auswahl, siehe index.css)
      const tabs = row.parentElement?.querySelector<HTMLElement>('[role=tablist]')
      const views = tabs ? tabs.offsetWidth + 1 + 2 * gap : 0
      // die Zeitsteuerung und der Strich danach (1 px, mx-1), je mit dem Abstand der Knöpfe
      const own = 9 + 2 * inner
      const shown = slot.childElementCount > 0
      const others = actions.getBoundingClientRect().width - (shown ? slot.getBoundingClientRect().width + own : 0)
      const hang = -parseFloat(getComputedStyle(actions).marginRight)
      setLevel(pickTimeLevel(widths, headerRoom({ content, brand: brandWidth, views, gap, others: others + own, hang, wraps: !short }), short))
    }
    const ro = new ResizeObserver(measure)
    for (const el of [row, actions, slot, ...Array.from(row.children)]) ro.observe(el)
    const speed = document.querySelector('[data-time-speed]')
    if (speed) ro.observe(speed)
    measure()
    return () => ro.disconnect()
  }, [slot, active, short])
  return active ? level : 0
}

export default function App() {
  const installPrompt = useInstallPrompt()
  const step = useStep()

  // Start: aus dem Link oder dem Ausgangszustand
  const [boot] = useState(() => {
    const link = fromHash(window.location.hash, INITIALS)
    const stored = loadConstants()
    // Die Adresse trägt immer alle Parameter: nach dem Neuladen (auch beim Sprachwechsel) ist es der
    // eigene Link mit den gemerkten Konstanten. Nur ein Link mit anderen Konstanten ist fremd.
    const foreign = link !== null && link.hasParams && !sameChanges(link.constants, stored)
    return { link, stored, foreign }
  })
  const [sim, setSim] = useState<Sim>(boot.link?.sim ?? load('sim', 'junction', (v): v is Sim => SIMS.includes(v as Sim)))
  // Die gewünschten Einstellungen; was davon gilt, leitet `params` unten ab. Die Adresse trägt nur die
  // sichtbare Simulation: die anderen drei merkt sich der Tab, damit ein Neuladen (Sprache, neue
  // Fassung, eingefügter Link) sie nicht zurücksetzt. Ohne Link beginnt alles beim Ausgangszustand.
  const [paramsBy, setParamsBy] = useState<Record<Sim, Params>>(() => {
    const link = boot.link
    if (!link) return INITIALS
    const c = withChanges(boot.foreign ? link.constants : boot.stored)
    const kept = load<Record<string, unknown>>('params', {}, isRecord, tabStore)
    const others = SIMS.map((s) => [s, validParams(s, isRecord(kept[s]) ? kept[s] : {}, c, INITIALS[s])])
    return { ...Object.fromEntries(others), [link.sim]: link.params }
  })
  // Hat ein Link Parameter, gelten genau seine Konstanten; die lokal gemerkten bleiben unberührt
  const [linkConstants, setLinkConstants] = useState<Record<string, number> | null>(boot.foreign && boot.link ? boot.link.constants : null)
  const [storedConstants, setStoredConstants] = useState<Record<string, number>>(boot.stored)
  const constantChanges = linkConstants ?? storedConstants
  const constants: Constants = useMemo(() => withChanges(constantChanges), [constantChanges])
  const setConstantChanges = useCallback(
    (next: Record<string, number>) => {
      if (linkConstants) setLinkConstants(next)
      else {
        setStoredConstants(next)
        save('constants', next)
      }
    },
    [linkConstants],
  )

  const [lensBy, setLensBy] = useState<Record<Sim, string>>(() => {
    const st = load<Record<string, string>>('lens', {}, (v): v is Record<string, string> => isRecord(v))
    const out = Object.fromEntries(SIMS.map((s) => [s, UIS[s].lenses.includes(st[s]) ? st[s] : UIS[s].lenses[0]])) as Record<Sim, string>
    if (boot.link?.lens && UIS[boot.link.sim].lenses.includes(boot.link.lens)) out[boot.link.sim] = boot.link.lens
    return out
  })
  const [chartBy, setChartBy] = useState<Record<Sim, string>>(() => {
    const st = load<Record<string, string>>('chart', {}, (v): v is Record<string, string> => isRecord(v))
    return Object.fromEntries(SIMS.map((s) => [s, UIS[s].charts.includes(st[s]) ? st[s] : UIS[s].charts[0]])) as Record<Sim, string>
  })
  const [tempoBy, setTempoBy] = useState<Record<Sim, Tempo>>(() => {
    const st = load<Record<string, unknown>>('tempo', {}, (v): v is Record<string, unknown> => isRecord(v))
    return Object.fromEntries(SIMS.map((s) => [s, isTempo(st[s]) ? st[s] : DEFAULT_TEMPO[s]])) as Record<Sim, Tempo>
  })
  // Schatten je Simulation, lokal gemerkt
  const [shadowsBy, setShadowsBy] = useState<Record<Sim, Shadow[]>>(loadShadows)
  const setShadows = (list: Shadow[]) => {
    const next = { ...shadowsBy, [sim]: list }
    setShadowsBy(next)
    save('shadows', next)
  }
  // Schatten und Konstanten folgen den anderen Tabs: jeder schreibt sie ganz und löschte sonst, was ein
  // anderer inzwischen geändert hat. Gespeichert wird darum nur beim Ändern, nie nach dem Lesen.
  useEffect(() => onOtherTab(['shadows'], () => setShadowsBy(loadShadows())), [])
  useEffect(() => onOtherTab(['constants'], () => setStoredConstants(loadConstants())), [])
  // Nur für diese Sitzung: Achsen der Landkarte, linear/log je Diagramm und der Schritt der Anleitung;
  // die Seitenleisten bauen sich beim Schließen, Ersetzen und Drehen ab
  const [axesBy, setAxesBy] = useState<Partial<Record<Sim, [string, string]>>>({})
  const [logBy, setLogBy] = useState<Partial<Record<Sim, Record<string, boolean>>>>({})
  const [guideStepBy, setGuideStepBy] = useState<Partial<Record<Sim, number>>>({})
  useEffect(() => save('lens', lensBy), [lensBy])
  useEffect(() => save('chart', chartBy), [chartBy])
  useEffect(() => save('tempo', tempoBy), [tempoBy])
  useEffect(() => save('sim', sim), [sim])

  // Seitenleisten: ab 1600 px zwei nebeneinander, sonst eine (usePanels); beim ersten Start die Messung
  // (auf dem Telefon und hochkant wäre sie eine Seite oder ein Blatt über der Werkbank: dort zu)
  const panels = usePanels<PanelKey>({
    initial: load<PanelKey[]>('panels', step === 'wide' ? ['measure'] : [], (v): v is PanelKey[] => Array.isArray(v) && v.every((k) => k === 'measure' || k === 'map' || k === 'guide')),
    max: 2,
  })
  useEffect(() => save('panels', panels.open), [panels.open.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const isOpen = panels.isOpen
  const togglePanel = panels.toggle
  const settingsArea = useArea()
  // Schmal und hochkant sind die Einstellungen eine Seite: eine Seitenleiste darunter (aus deren Formel
  // man eine Konstante angetippt hat) stünde als Blatt davor oder teilte sich den Bildschirm mit ihr. Sie
  // tritt zurück, bis die Einstellungen zu sind.
  const covered = settingsArea.open && step !== 'wide'

  // Was gilt: die gewünschte Einstellung innerhalb der Grenzen, die mit den Konstanten wandern. Gemerkt
  // bleibt der Wunsch: beim Tippen einer Konstante (5000 über 5 und 50) kommt er mit ihr zurück.
  const params = useMemo(() => sanitize(sim, paramsBy[sim], constants, INITIALS[sim]), [sim, paramsBy, constants])
  const ui = UIS[sim]
  // Jede Änderung höchstens bis an die Grenzen der Regler (src/lib/limits.ts); dort ein Hinweis, warum
  const setParams = useCallback(
    (patch: Params) => {
      if (Object.keys(patch).length === 0) return
      setParamsBy((all) => {
        const prev = sanitize(sim, all[sim], constants, INITIALS[sim])
        const next = restrict(sim, prev, patch, constants)
        const wanted = { ...prev, ...patch }
        // auch Spannungen, die eine Auswahl (Material) mitzieht
        if (Object.keys(wanted).some((k) => next[k] !== wanted[k])) {
          const why = violatedLimits(sim, wanted, constants)[0]
          if (why) queueMicrotask(() => toast(m.limitReached, { id: 'limit', description: m.limitReasons[why] }))
        }
        return { ...all, [sim]: next }
      })
    },
    [sim, constants],
  )
  // Zählt, was von Hand geändert wird (Regler, Landkarte, Zurücksetzen, Voreinstellung, Schatten): die
  // Anleitung bricht dann ihr Gleiten ab, statt es zu überschreiben
  const edits = useRef(0)
  const editParams = useCallback(
    (patch: Params) => {
      if (Object.keys(patch).length === 0) return
      edits.current++
      setParams(patch)
    },
    [setParams],
  )

  // Zustand in der Adresse, ohne neuen Eintrag im Verlauf. Gedrosselt: beim Ziehen änderte sie sich
  // 60-mal je Sekunde, Safari wirft nach 100 Aufrufen in kurzer Zeit einen Fehler. Daneben für diesen
  // Tab alle vier Simulationen. Steht dort schon ein anderer Link (eingefügt, Zurück), lädt die Seite
  // gerade neu (main.tsx): ihn nicht mit dem alten Zustand überschreiben.
  const ownHash = useRef(window.location.hash)
  useEffect(() => {
    const hash = toHash(sim, params, lensBy[sim], constantChanges)
    const id = window.setTimeout(() => {
      try {
        if (window.location.hash === ownHash.current && hash !== ownHash.current) {
          window.history.replaceState(null, '', hash)
          ownHash.current = window.location.hash
        }
      } catch {
        /* zu viele Aufrufe: der nächste Stand schreibt sie */
      }
      save('params', Object.fromEntries(SIMS.map((s) => [s, sanitize(s, paramsBy[s], constants, INITIALS[s])])), tabStore)
    }, 250)
    return () => window.clearTimeout(id)
  }, [sim, params, paramsBy, lensBy, constants, constantChanges])

  const copyLink = useCallback(async () => {
    const url = window.location.origin + window.location.pathname + toHash(sim, params, lensBy[sim], constantChanges)
    try {
      await navigator.clipboard.writeText(url)
      toast.success(m.linkCopied, { description: m.linkCopiedText })
    } catch {
      window.prompt(m.linkPrompt, url)
    }
  }, [sim, params, lensBy, constantChanges])

  // Eine Voreinstellung ersetzt alle Parameter der Simulation
  const applyPreset = useCallback(
    (p: Params) => {
      edits.current++
      setParamsBy((all) => ({ ...all, [sim]: p }))
    },
    [sim],
  )
  const reset = useCallback(() => applyPreset(INITIALS[sim]), [applyPreset, sim])
  // Ein Schatten bringt seine Konstanten mit: beides in einem Schritt, geprüft wird mit ihnen
  const applyShadow = useCallback(
    (s: Shadow) => {
      applyPreset(s.params)
      if (!sameChanges(s.constants, constantChanges)) setConstantChanges({ ...s.constants })
    },
    [applyPreset, constantChanges, setConstantChanges],
  )

  // Warnungen der Konstanten
  const changedKeys = changed(constants)
  const warnValues = valueWarnings(constants)
  const warnModel = useMemo(() => modelWarnings(sim, params, constants), [sim, params, constants])
  const unreliable = warnValues.length > 0 || warnModel.length > 0
  const [focusConstant, setFocusConstant] = useState<string | null>(null)
  const openConstants = useCallback(
    (key: string | null) => {
      setFocusConstant(key ?? warnValues[0] ?? warnModel[0]?.constants[0] ?? changedKeys[0] ?? null)
      settingsArea.showSection('constants')
    },
    [settingsArea, warnValues, warnModel, changedKeys],
  )

  const sections = useMemo<AreaSection[]>(
    () => [
      {
        key: 'general',
        icon: Settings2,
        label: m.settingsGeneral,
        value: languageName(getLocale()),
        content: <GeneralSettings prompt={installPrompt} />,
      },
      {
        key: 'constants',
        icon: Sigma,
        label: m.constants,
        value: changedKeys.length ? <span className={cn('text-xs', unreliable && 'text-warning')}>{unreliable ? m.unreliable : m.constantsChanged}</span> : undefined,
        content: (
          <ConstantsSettings
            constants={constants}
            changes={constantChanges}
            setChanges={setConstantChanges}
            modelWarnings={warnModel}
            focus={focusConstant}
          />
        ),
      },
      {
        key: 'about',
        icon: Info,
        label: m.about,
        value: <span className="font-mono text-xs">v{__APP_VERSION__}</span>,
        content: <AboutSettings />,
      },
    ],
    [installPrompt, constants, constantChanges, setConstantChanges, warnModel, focusConstant, changedKeys.length, unreliable],
  )
  // Kurze Namen auf dem Telefon (Tabs in der Leiste unten), quer (der Header legt dort weniger in jeden
  // Teil) und sonst unter 1112 px: die eine Zeile des Headers hielte neben Zeitsteuerung, Status und
  // Knöpfen die Tabs nicht (Englisch, mit „Constants changed“), auf dem iPad hochkant auch ohne. Beim
  // Drehen bleiben die Namen dieselben
  const short = useMedia(SHORT_QUERY)
  const tight = useMedia('(width < 1112px)')
  // breit, aber niedrig (iPad mini quer unter Safaris Leisten): Seitenleisten, die Werkbank aber wie
  // auf dem Telefon quer. Die Zeitsteuerung steht breit und quer im Header (auf dem Telefon quer wie
  // auf dem Desktop), hochkant oben rechts in der Werkbank.
  const [timeSlot, setTimeSlot] = useState<HTMLDivElement | null>(null)
  const timeInHeader = step === 'wide' || short
  const timeLevel = useHeaderTimeLevel(timeSlot, timeInHeader, short)
  const shortNames = step === 'narrow' || short || tight
  const views = useMemo(() => SIMS.map((value) => ({ value, label: shortNames ? SIM_SHORT[value]() : SIM_LABEL[value]() })), [shortNames])

  // Unter 1440 px nur das Symbol (der Header bleibt einzeilig), Text im Tooltip
  const statusText = unreliable ? m.unreliable : m.constantsChanged
  const statusChip = changedKeys.length > 0 && (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="ghost" className={cn('h-9 px-2 text-xs', unreliable ? 'text-warning' : 'text-muted-foreground')} onClick={() => openConstants(null)} aria-label={statusText} />
        }
      >
        {unreliable ? <AlertTriangle data-icon="inline-start" /> : <Sigma data-icon="inline-start" />}
        <span className="hidden min-[1440px]:inline">{statusText}</span>
      </TooltipTrigger>
      <TooltipContent>{statusText}</TooltipContent>
    </Tooltip>
  )

  const tempo = tempoBy[sim]
  const applyGuide = useCallback(
    (patch: Params, lens?: string, chart?: string) => {
      setParams(patch)
      if (lens) setLensBy((l) => ({ ...l, [sim]: lens }))
      if (chart) setChartBy((c) => ({ ...c, [sim]: chart }))
    },
    [setParams, sim],
  )

  const guideProps = {
    index: guideStepBy[sim] ?? 0,
    setIndex: (i: number) => setGuideStepBy((all) => ({ ...all, [sim]: i })),
    edits,
  }

  return (
    <TooltipProvider>
      <AppShell
        title={m.appTitle}
        brand={
          <>
            <Logo />
            <BrandName text={m.appTitle} />
          </>
        }
        actions={
          <>
            {timeInHeader && (
              <>
                <div ref={setTimeSlot} className="peer flex items-center empty:hidden" />
                <div aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border peer-empty:hidden" />
              </>
            )}
            {statusChip}
            <PresetMenu sim={sim} params={params} apply={applyPreset} />
            <HeaderButton label={m.measurement} pressed={isOpen('measure')} onClick={() => togglePanel('measure')}>
              <ChartLine />
            </HeaderButton>
            <HeaderButton label={m.map} pressed={isOpen('map')} onClick={() => togglePanel('map')}>
              <MapIcon />
            </HeaderButton>
            {step === 'wide' ? (
              // unter 1440 px nur das Symbol: der Name steht dann im Tooltip (DESIGN.md)
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button variant="ghost" className={cn('h-9 gap-2 px-2.5 min-[1440px]:px-3', isOpen('guide') && 'bg-accent')} onClick={() => togglePanel('guide')} aria-pressed={isOpen('guide')} aria-label={m.guide} />
                  }
                >
                  <BookOpen />
                  <span className="hidden min-[1440px]:inline">{m.guide}</span>
                </TooltipTrigger>
                <TooltipContent className="min-[1440px]:hidden">{m.guide}</TooltipContent>
              </Tooltip>
            ) : (
              <HeaderButton label={m.guide} pressed={isOpen('guide')} onClick={() => togglePanel('guide')}>
                <BookOpen />
              </HeaderButton>
            )}
            <HeaderButton
              label={m.settings}
              onClick={() => {
                // über das Zahnrad ohne Ziel: sonst sprang der Abschnitt Konstanten zur zuletzt gezeigten
                setFocusConstant(null)
                settingsArea.toggle()
              }}
            >
              <SlidersHorizontal />
            </HeaderButton>
          </>
        }
      >
        <Views value={sim} onValueChange={setSim} items={views} label={m.simsLabel} />
        <SimRoot
          key={sim}
          ui={ui}
          params={params}
          setParams={editParams}
          constants={constants}
          lens={lensBy[sim]}
          setLens={(l) => setLensBy((all) => ({ ...all, [sim]: l }))}
          tempo={tempo}
          setTempo={(t) => setTempoBy((all) => ({ ...all, [sim]: { ...all[sim], ...t } }))}
          resetTempo={() => setTempoBy((all) => ({ ...all, [sim]: DEFAULT_TEMPO[sim] }))}
          tempoDefault={isDefaultTempo(sim, tempo)}
          onCopyLink={copyLink}
          onReset={reset}
          openConstant={(k) => openConstants(k)}
          timeSlot={timeInHeader && timeLevel < 3 ? timeSlot : null}
          timeLevel={timeLevel < 3 ? (timeLevel as 0 | 1 | 2) : 0}
          shadows={shadowsBy[sim]}
          setShadows={setShadows}
          applyShadow={applyShadow}
          guide={
            isOpen('guide') && step !== 'wide' ? (
              <GuidePanel sim={sim} params={params} apply={applyGuide} constantsChanged={changedKeys.length > 0} constants={constants} initial={INITIALS[sim]} {...guideProps} compact onClose={() => panels.hide('guide')} />
            ) : null
          }
          panels={(runtime: SimRuntime) => (
            <>
              <Panel open={isOpen('measure') && !covered} onClose={() => panels.hide('measure')} title={m.measurement} width={PANEL_WIDTHS.measure} storageKey={`${APP_SLUG}:width-measure`} closeLabel={m.close} backLabel={m.back} resizeLabel={m.panelWidth}>
                <MeasurementPanel
                  ui={ui}
                  state={runtime.state}
                  params={(runtime.state as { params: Params }).params}
                  constants={constants}
                  detected={runtime.detected}
                  chart={chartBy[sim]}
                  setChart={(c) => setChartBy((all) => ({ ...all, [sim]: c }))}
                  logBy={logBy[sim] ?? {}}
                  setLog={(c, v) => setLogBy((all) => ({ ...all, [sim]: { ...all[sim], [c]: v } }))}
                  shadows={runtime.shadows}
                  storage={runtime.storage}
                  transient={runtime.transient}
                />
              </Panel>
              <Panel open={isOpen('map') && !covered} onClose={() => panels.hide('map')} title={m.map} width={PANEL_WIDTHS.map} storageKey={`${APP_SLUG}:width-map`} closeLabel={m.close} backLabel={m.back} resizeLabel={m.panelWidth}>
                <MapPanel ui={ui} axes={axesBy[sim] ?? ui.mapDefault} setAxes={(a) => setAxesBy((all) => ({ ...all, [sim]: a }))} params={params} setParams={editParams} constants={constants} detected={runtime.detected} />
              </Panel>
              {/* Breit steht die Anleitung in der Seitenleiste; sonst als Karte über dem Bauelement, damit
                  die Werkbank sichtbar und bedienbar bleibt */}
              <Panel open={isOpen('guide') && step === 'wide'} onClose={() => panels.hide('guide')} title={m.guide} width={PANEL_WIDTHS.guide} storageKey={`${APP_SLUG}:width-guide`} closeLabel={m.close} backLabel={m.back} resizeLabel={m.panelWidth}>
                <GuidePanel sim={sim} params={params} apply={applyGuide} constantsChanged={changedKeys.length > 0} constants={constants} initial={INITIALS[sim]} {...guideProps} />
              </Panel>
            </>
          )}
        />
        <Area state={settingsArea} title={m.settings} sections={sections} closeLabel={m.close} backLabel={m.back} />
      </AppShell>
      <PwaPrompt />
    </TooltipProvider>
  )
}

export { DEFAULTS }
