import { AlertTriangle, BookOpen, ChartLine, Info, Map as MapIcon, Settings2, SlidersHorizontal, Sigma } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { SimRoot, type SimRuntime } from '@/components/bench/sim-root'
import { Logo } from '@/components/brand'
import { ConstantsSettings } from '@/components/constants-settings'
import { GuidePanel } from '@/components/guide'
import { MapPanel } from '@/components/map'
import { MeasurementPanel } from '@/components/measurement'
import { AppShell } from '@/components/ohmtools/app-shell'
import { Area, type AreaSection } from '@/components/ohmtools/area'
import { Panel, useArea } from '@/components/ohmtools/panel'
import { languageName } from '@/components/ohmtools/settings'
import { Views } from '@/components/ohmtools/views'
import { PwaPrompt } from '@/components/pwa-prompt'
import { AboutSettings, GeneralSettings } from '@/components/settings'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useInstallPrompt } from '@/hooks/use-install-prompt'
import { getLocale, m } from '@/i18n'
import { modelWarnings } from '@/lib/checks'
import { DEFAULTS, changed, valueWarnings, withChanges, type Constants } from '@/lib/constants'
import { transition } from '@/lib/ohmtools/motion'
import { useStep } from '@/lib/ohmtools/steps'
import { toast } from '@/lib/ohmtools/toast'
import { SIMS, type Sim } from '@/lib/sims'
import { isRecord, isString, load, save } from '@/lib/storage'
import { DEFAULT_TEMPO, isDefaultTempo, type Tempo } from '@/lib/tempo'
import { fromHash, toHash } from '@/lib/url'
import { isShadow, MAX_SHADOWS, type Shadow } from '@/lib/shadows'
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

type PanelKey = 'measure' | 'map' | 'guide'

function HeaderButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn('size-10 compact:size-9', pressed && 'bg-accent')}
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

const isTempo = (v: unknown): v is Tempo => isRecord(v) && typeof v.slow === 'number' && typeof v.step === 'number' && typeof v.particles === 'number' && typeof v.auto === 'boolean'

export default function App() {
  const installPrompt = useInstallPrompt()
  const step = useStep()

  // Start: aus dem Link oder dem Ausgangszustand
  const [boot] = useState(() => {
    const link = fromHash(window.location.hash, INITIALS)
    const stored = load<Record<string, number>>('constants', {}, (v): v is Record<string, number> => isRecord(v))
    return { link, stored }
  })
  const [sim, setSim] = useState<Sim>(boot.link?.sim ?? (load('sim', 'junction', isString) as Sim))
  const [paramsBy, setParamsBy] = useState<Record<Sim, Params>>(() => ({
    ...INITIALS,
    ...(boot.link ? { [boot.link.sim]: boot.link.params } : {}),
  }))
  // Hat ein Link Parameter, gelten genau seine Konstanten; die lokal gemerkten bleiben unberührt
  const [linkConstants, setLinkConstants] = useState<Record<string, number> | null>(boot.link?.hasParams ? boot.link.constants : null)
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
  // Schatten je Simulation, lokal gemerkt; fehlende Parameter (ältere Fassung) aus dem Ausgangszustand
  const [shadowsBy, setShadowsBy] = useState<Record<Sim, Shadow[]>>(() => {
    const st = load<Record<string, unknown>>('shadows', {}, (v): v is Record<string, unknown> => isRecord(v))
    return Object.fromEntries(
      SIMS.map((s) => {
        const list = Array.isArray(st[s]) ? (st[s] as unknown[]).filter(isShadow).slice(0, MAX_SHADOWS) : []
        return [s, list.map((sh) => ({ ...sh, params: { ...INITIALS[s], ...sh.params } }))]
      }),
    ) as Record<Sim, Shadow[]>
  })
  useEffect(() => save('shadows', shadowsBy), [shadowsBy])
  useEffect(() => save('lens', lensBy), [lensBy])
  useEffect(() => save('chart', chartBy), [chartBy])
  useEffect(() => save('tempo', tempoBy), [tempoBy])
  useEffect(() => save('sim', sim), [sim])

  // Seitenleisten: höchstens eine offen; beim ersten Start die Messung
  // (auf dem Telefon und hochkant wäre sie eine Seite oder ein Blatt über der Werkbank: dort zu)
  const [panel, setPanelState] = useState<PanelKey | null>(() =>
    load<PanelKey | null>('panel', step === 'wide' ? 'measure' : null, (v): v is PanelKey | null => v === null || v === 'measure' || v === 'map' || v === 'guide'),
  )
  const setPanel = useCallback(
    (next: PanelKey | null) => {
      const kind = step === 'wide' ? 'panel' : step === 'narrow' ? (next ? 'forward' : 'back') : null
      const apply = () => {
        setPanelState(next)
        save('panel', next)
      }
      if (kind) transition(kind, apply)
      else apply()
    },
    [step],
  )
  const togglePanel = (p: PanelKey) => setPanel(panel === p ? null : p)
  const settingsArea = useArea()

  const params = paramsBy[sim]
  const ui = UIS[sim]
  const setParams = useCallback(
    (patch: Params) => {
      if (Object.keys(patch).length === 0) return
      setParamsBy((all) => ({ ...all, [sim]: { ...all[sim], ...patch } }))
    },
    [sim],
  )

  // Zustand in der Adresse, ohne neuen Eintrag im Verlauf
  useEffect(() => {
    const hash = toHash(sim, params, lensBy[sim], constantChanges)
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash)
  }, [sim, params, lensBy, constantChanges])

  const copyLink = useCallback(async () => {
    const url = window.location.origin + window.location.pathname + toHash(sim, params, lensBy[sim], constantChanges)
    try {
      await navigator.clipboard.writeText(url)
      toast.success(m.linkCopied, { description: m.linkCopiedText })
    } catch {
      window.prompt(m.linkPrompt, url)
    }
  }, [sim, params, lensBy, constantChanges])

  const reset = useCallback(() => setParamsBy((all) => ({ ...all, [sim]: INITIALS[sim] })), [sim])

  // Laufzeit der Simulation für die Seitenleisten
  const [runtime, setRuntime] = useState<SimRuntime | null>(null)
  const onRuntime = useCallback((r: SimRuntime) => setRuntime(r), [])

  // Warnungen der Konstanten
  const changedKeys = changed(constants)
  const warnValues = valueWarnings(constants)
  const warnModel = useMemo(() => modelWarnings(sim, params, constants), [sim, params, constants])
  const unreliable = warnValues.length > 0 || warnModel.length > 0
  const [focusConstant, setFocusConstant] = useState<string | null>(null)
  const openConstants = useCallback(
    (key: string | null) => {
      setFocusConstant(key ?? warnValues[0] ?? warnModel[0]?.constants[0] ?? changedKeys[0] ?? null)
      settingsArea.show()
      // Die Einstellungen öffnen mit „Allgemein“; den Abschnitt „Konstanten“ wählen
      window.setTimeout(() => {
        const label = Array.from(document.querySelectorAll('nav button span')).find((el) => el.textContent?.trim() === m.constants)
        label?.closest('button')?.click()
      }, 80)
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
  // Auf dem Telefon stehen die Tabs in der Leiste unten: kurze Namen
  const views = useMemo(() => SIMS.map((value) => ({ value, label: step === 'narrow' ? SIM_SHORT[value]() : SIM_LABEL[value]() })), [step])

  // Breit unter 1440 px und auf dem Telefon nur das Symbol (der Header bleibt einzeilig), Text im Tooltip
  const statusText = unreliable ? m.unreliable : m.constantsChanged
  const statusChip = changedKeys.length > 0 && (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="ghost" className={cn('h-9 px-2 text-xs', unreliable ? 'text-warning' : 'text-muted-foreground')} onClick={() => openConstants(null)} aria-label={statusText} />
        }
      >
        {unreliable ? <AlertTriangle data-icon="inline-start" /> : <Sigma data-icon="inline-start" />}
        <span className={cn(step === 'narrow' ? 'sr-only' : step === 'wide' ? 'hidden min-[1440px]:inline' : '')}>{statusText}</span>
      </TooltipTrigger>
      <TooltipContent>{statusText}</TooltipContent>
    </Tooltip>
  )

  const tempo = tempoBy[sim]
  const [timeSlot, setTimeSlot] = useState<HTMLDivElement | null>(null)
  const applyGuide = useCallback(
    (patch: Params, lens?: string, chart?: string) => {
      setParams(patch)
      if (lens) setLensBy((l) => ({ ...l, [sim]: lens }))
      if (chart) setChartBy((c) => ({ ...c, [sim]: chart }))
    },
    [setParams, sim],
  )

  return (
    <TooltipProvider>
      <AppShell
        title={m.appTitle}
        brand={
          <>
            <Logo />
            <span className="font-heading text-base font-semibold">{m.appTitle}</span>
          </>
        }
        actions={
          <>
            {step === 'wide' && (
              <>
                <div ref={setTimeSlot} className="flex items-center" />
                <div aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />
              </>
            )}
            {statusChip}
            <HeaderButton label={m.measurement} pressed={panel === 'measure'} onClick={() => togglePanel('measure')}>
              <ChartLine />
            </HeaderButton>
            <HeaderButton label={m.map} pressed={panel === 'map'} onClick={() => togglePanel('map')}>
              <MapIcon />
            </HeaderButton>
            {step === 'wide' ? (
              <Button variant="ghost" className={cn('h-9 gap-2 px-2.5 min-[1440px]:px-3', panel === 'guide' && 'bg-accent')} onClick={() => togglePanel('guide')} aria-pressed={panel === 'guide'} aria-label={m.guide}>
                <BookOpen />
                <span className="hidden min-[1440px]:inline">{m.guide}</span>
              </Button>
            ) : (
              <HeaderButton label={m.guide} pressed={panel === 'guide'} onClick={() => togglePanel('guide')}>
                <BookOpen />
              </HeaderButton>
            )}
            <HeaderButton label={m.settings} onClick={settingsArea.toggle}>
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
          setParams={setParams}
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
          onRuntime={onRuntime}
          timeSlot={step === 'wide' ? timeSlot : null}
          shadows={shadowsBy[sim]}
          setShadows={(list) => setShadowsBy((all) => ({ ...all, [sim]: list }))}
          guide={
            panel === 'guide' && step !== 'wide' ? (
              <GuidePanel sim={sim} apply={applyGuide} constantsChanged={changedKeys.length > 0} initial={INITIALS[sim]} compact onClose={() => setPanel(null)} />
            ) : null
          }
        >
          <Panel open={panel === 'measure'} onClose={() => setPanel(null)} title={m.measurement} closeLabel={m.close} backLabel={m.back}>
            {runtime && (
              <MeasurementPanel
                ui={ui}
                state={runtime.state}
                params={params}
                constants={constants}
                detected={runtime.detected}
                chart={chartBy[sim]}
                setChart={(c) => setChartBy((all) => ({ ...all, [sim]: c }))}
                shadows={runtime.shadows}
                storage={runtime.storage}
                transient={runtime.transient}
              />
            )}
          </Panel>
          <Panel open={panel === 'map'} onClose={() => setPanel(null)} title={m.map} closeLabel={m.close} backLabel={m.back}>
            {runtime && <MapPanel ui={ui} params={params} setParams={setParams} constants={constants} detected={runtime.detected} />}
          </Panel>
          {/* Breit steht die Anleitung in der Seitenleiste; sonst als Karte über dem Bauelement, damit die
              Werkbank sichtbar und bedienbar bleibt */}
          <Panel open={panel === 'guide' && step === 'wide'} onClose={() => setPanel(null)} title={m.guide} closeLabel={m.close} backLabel={m.back}>
            <GuidePanel sim={sim} apply={applyGuide} constantsChanged={changedKeys.length > 0} initial={INITIALS[sim]} />
          </Panel>
        </SimRoot>
        <Area open={settingsArea.open} onClose={settingsArea.hide} title={m.settings} sections={sections} closeLabel={m.close} backLabel={m.back} />
      </AppShell>
      <PwaPrompt />
    </TooltipProvider>
  )
}

export { DEFAULTS }
