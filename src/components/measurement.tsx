import { ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Sub } from '@/components/sub'
import { Computed, formatRef } from '@/components/bench/fields'
import { Chart } from '@/components/chart'
import { Popup, PopupItem } from '@/components/ohmtools/popup'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { effectText, m } from '@/i18n'
import { formatNumber, plainSub } from '@/lib/format'
import type { Constants } from '@/lib/constants'
import { effectOf } from '@/lib/effects'
import { shownRecombination } from '@/lib/plans'
import type { BipolarState } from '@/lib/sims/bipolar'
import { SHADOW_VAR } from '@/lib/shadows'
import type { Detected } from '@/lib/sims/common'
import { cn } from '@/lib/utils'
import type { Params, ShownShadow, SimUI } from '@/sims/types'

/**
 * Seitenleiste „Messung“: ein Diagramm (der Titel wählt es), die Karte „Effekt“ mit Erklärung, Seite
 * und bis zu zwei Hinweisen, darunter drei Werte; jeder Wert öffnet beim Tippen seine Formel.
 */
export function MeasurementPanel({
  ui,
  state,
  params,
  constants,
  detected,
  chart,
  setChart,
  shadows,
  storage,
  transient,
}: {
  ui: SimUI<unknown>
  state: unknown
  params: Params
  constants: Constants
  detected: Detected
  chart: string
  setChart: (c: string) => void
  shadows: readonly ShownShadow[]
  storage: boolean
  transient: { times: Float64Array; j: Float64Array; t: number; ts: number } | null
}) {
  // linear oder logarithmisch je Diagramm; Ausgangskennlinien beginnen linear, die anderen logarithmisch
  const [logBy, setLogBy] = useState<Record<string, boolean>>({})
  const key = ui.charts.includes(chart) ? chart : ui.charts[0]
  const log = logBy[key] ?? !(ui.linearCharts ?? []).includes(key)
  const setLog = (v: boolean) => setLogBy((all) => ({ ...all, [key]: v }))
  const spec = useMemo(() => ui.chart(key, state, params, constants, { log }), [ui, key, state, params, constants, log])
  const shadowSpecs = useMemo(
    () => shadows.map((sh) => ({ spec: ui.chart(key, sh.state, sh.params, sh.constants, { log }), color: `var(--${SHADOW_VAR[sh.color]})` })),
    [ui, key, shadows, log],
  )
  return (
    <div className="flex flex-col gap-2 pb-4">
      <div className="flex flex-col gap-2 rounded-lg border bg-card px-3 pt-1 pb-3">
        {/* Passen Titel und linear/log nicht nebeneinander (278 px), rückt der Umschalter rechts darunter,
            statt die Seitenleiste waagrecht scrollen zu lassen */}
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <Popup
            kind="menu"
            title={m.chartChoose}
            checks
            trigger={
              <button type="button" className="-ml-1 flex h-11 items-center gap-1 rounded-md px-1 font-semibold hover:bg-accent" aria-label={`${m.chartChoose}: ${m.charts[key]}`}>
                <Sub text={m.charts[key]} />
                <ChevronDown className="size-4 text-muted-foreground" />
              </button>
            }
          >
            {ui.charts.map((c) => (
              <PopupItem key={c} checked={c === key} onSelect={() => setChart(c)}>
                <Sub text={m.charts[c]} />
              </PopupItem>
            ))}
          </Popup>
          {spec.scaleToggle && (
            <Tabs className="ml-auto" value={log ? 'log' : 'lin'} onValueChange={(v) => setLog(v === 'log')}>
              <TabsList aria-label={m.scale}>
                <TabsTrigger value="lin">{m.linear}</TabsTrigger>
                <TabsTrigger value="log">{m.log}</TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        </div>
        <Chart spec={spec} shadows={shadowSpecs} />
        {spec.note && <p className="text-xs text-muted-foreground"><Sub text={spec.note} /></p>}
        <p className="sr-only">{plainSub(spec.description)}</p>
      </div>
      {transient && <TransientChart tr={transient} />}
      <EffectCard ui={ui} state={state} detected={detected} storage={storage} />
      <div className="flex flex-col">
        {ui.rows(state).map((r, i) => (
          // ein langer Name bricht um, statt abgeschnitten zu werden
          <div key={r.quantity} className={cn('flex min-h-10 items-center justify-between gap-2 py-1.5', i && 'border-t')}>
            <span className="min-w-0"><Sub text={r.label ?? m.quantityNames[r.quantity]} /></span>
            <Computed formula={r.formula} quantity={r.quantity} value={r.value} />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Karte „Effekt“: roter Punkt, Name des Falls, Erklärung, Seite; darunter bis zu zwei Hinweise */
export function EffectCard({ ui, state, detected, storage }: { ui: SimUI<unknown>; state: unknown; detected: Detected; storage: boolean }) {
  const key = storage ? 'storage' : detected.case
  // pnp und pFET: Texte mit Löchern statt Elektronen und gespiegelten Spannungen
  const prmType = (state as { params?: { type?: string } }).params?.type
  const mirrored = prmType === 'pnp' || prmType === 'pfet'
  const t = effectText(ui.sim, key, mirrored)
  const eff = effectOf(ui.sim, key)
  const hints = detected.hints.filter((h) => h !== key && m.effects[`${ui.sim}.${h}`]).slice(0, 2)
  let extra: string | null = null
  if (ui.sim === 'bipolar') {
    const s = state as BipolarState
    const r = shownRecombination(s.alphaT)
    const real = formatShare(r.real)
    // nur wo Minoritäten durch die Basis laufen (α_T ist sonst kein Anteil); beim pnp sind es Löcher
    const carriers = s.params.type === 'pnp' ? m.holesWord : m.electronsWord
    const flowing = (detected.case === 'active' || detected.case === 'saturation') && s.alphaT >= 0 && s.alphaT <= 1
    if (flowing && r.exaggerated) extra = m.recombinedShown(m.oneIn('20'), real, carriers)
    else if (flowing && r.real > 0.5) extra = m.arriveShown(formatShare(1 - r.real), carriers)
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3" aria-live="polite">
      <div className="flex items-center gap-2">
        <span className="size-2 shrink-0 rounded-full bg-red" />
        <span className="font-semibold"><Sub text={t?.title ?? key} /></span>
        {eff && <span className="ml-auto font-mono text-xs text-muted-foreground">{eff.id}</span>}
      </div>
      {t && <p><Sub text={t.text} /></p>}
      {extra && <p className="text-xs"><Sub text={extra} /></p>}
      {eff && <p className="font-mono text-xs text-muted-foreground">{formatRef(eff.ref)}</p>}
      {hints.map((h) => {
        const ht = effectText(ui.sim, h, mirrored)!
        const he = effectOf(ui.sim, h)
        return (
          <div key={h} className="border-t pt-2 text-xs">
            <span className="font-medium"><Sub text={ht.title} /></span>
            {he && <span className="ml-1 font-mono text-muted-foreground">{he.id}</span>}
            <p className="text-muted-foreground"><Sub text={ht.text} /></p>
          </div>
        )
      })}
    </div>
  )
}

/** Anteil als „3 von 10 000“ */
export function formatShare(x: number): string {
  if (x <= 0) return '0'
  if (x >= 0.05) return `${Math.round(x * 100)} %`
  const denom = 10 ** Math.ceil(-Math.log10(x) + 1)
  const k = Math.round(x * denom)
  return m.nIn(String(k), formatNumber(denom))
}

/** Strom über der Zeit während eines Vorgangs (Speicherladung, Licht): blendet sich ein */
function TransientChart({ tr }: { tr: { times: Float64Array; j: Float64Array; t: number; ts: number } }) {
  const n = tr.times.length
  const step = Math.max(1, Math.floor(n / 120))
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i < n; i += step) {
    if (tr.times[i] > tr.t) break
    xs.push(tr.times[i] * 1e6)
    ys.push(tr.j[i])
  }
  const all = Array.from(tr.j)
  const spec = {
    x: { label: `${m.axis.time} t in µs`, min: 0, max: tr.times[n - 1] * 1e6 },
    y: { label: `${m.axis.currentDensity} j in A/cm²`, min: Math.min(0, ...all) * 1.05, max: Math.max(0, ...all.map((v) => Math.min(v, Math.abs(Math.min(...all)) * 3 || v))) * 1.05 },
    series: [{ x: xs, y: ys, color: 'fg' as const, width: 2 }],
    guides: Number.isFinite(tr.ts) ? [{ x: tr.ts * 1e6, text: 't_s' }] : [],
    description: m.charts.current,
  }
  return (
    <div className="animate-in rounded-lg border bg-card px-3 pt-2 pb-3 duration-560 fade-in-0">
      <span className="text-sm font-semibold">{m.charts.current}</span>
      <Chart spec={spec} height={130} />
    </div>
  )
}
