import { AlertTriangle, ChevronDown, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Sub } from '@/components/sub'
import { Popup, PopupItem } from '@/components/ohmtools/popup'
import { Tex } from '@/components/tex'
import { Button } from '@/components/ui/button'
import { m } from '@/i18n'
import type { ModelWarning } from '@/lib/checks'
import { DEFS, GROUPS, MATERIALS, MOBILITY_ORDER, ORDERED, trusted, withinLimits, type ConstDef, type Constants, type Group, type Material } from '@/lib/constants'
import { formatTrim, parseNumber, plainSub, unitBesideInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import { formatRef } from '@/components/bench/fields'


function shown(d: ConstDef, v: number): string {
  return formatTrim(v / d.scale, 6)
}

/**
 * Abschnitt „Konstanten“ der Einstellungen: jeder Hintergrundwert, mit dem die App rechnet, in Gruppen
 * zum Aufklappen. Ein geänderter Wert ist markiert und hat einen Knopf zurück; Werte außerhalb des
 * Vertrauensbereichs warnen, verbieten aber nichts. Erst die festen Grenzen weisen eine Eingabe ab.
 */
export function ConstantsSettings({
  constants,
  changes,
  setChanges,
  modelWarnings,
  focus,
}: {
  constants: Constants
  changes: Record<string, number>
  setChanges: (c: Record<string, number>) => void
  modelWarnings: ModelWarning[]
  focus: string | null
}) {
  const [material, setMaterial] = useState<Material>('Si')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [ask, setAsk] = useState(false)
  useEffect(() => {
    if (!focus) return
    const d = DEFS.find((x) => x.key === focus)
    if (!d) return
    if (d.material) setMaterial(d.material)
    setOpen((o) => ({ ...o, [d.group]: true }))
    const id = window.setTimeout(() => document.getElementById(`const-${focus}`)?.scrollIntoView({ block: 'center' }), 80)
    return () => window.clearTimeout(id)
  }, [focus])
  const set = (key: string, v: number | null) => {
    const next = { ...changes }
    const d = DEFS.find((x) => x.key === key)
    if (v === null || (d && v === d.value)) delete next[key]
    else next[key] = v
    setChanges(next)
  }
  const warn = (d: ConstDef) => {
    const v = constants[d.key]
    if (v === d.value) return null
    if (!trusted(d.key, v)) return m.trustWarning(m.trustWhy[d.kind])
    const swapped = ([a, b]: readonly [string, string]) => (a === d.key || b === d.key) && constants[a] >= constants[b]
    if (ORDERED.some(swapped)) return m.orderWarning
    if (MOBILITY_ORDER.some(swapped)) return m.mobilityWarning
    return null
  }
  return (
    <div className="flex flex-col">
      <section className="flex flex-col gap-3 py-6 first:pt-2 compact:first:pt-4">
        <p className="text-xs text-muted-foreground">{m.constantsHint}</p>
        {modelWarnings.map((w) => (
          <div key={w.assumption} className="flex gap-2 rounded-md border border-warning/50 p-2 text-xs text-warning">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              <span className="font-medium">{m.modelWarningTitle}: </span>
              <Sub text={`${m.assumptions[w.assumption]} ${m.affects(w.constants.map((k) => { const d = DEFS.find((x) => x.key === k); return d ? `${m.constNames[d.base]}${d.material ? ` (${d.material})` : ''}` : k }).join(', '))}`} />
            </span>
          </div>
        ))}
        <Button variant="outline" className="self-start" disabled={Object.keys(changes).length === 0} onClick={() => setAsk(true)}>
          <RotateCcw data-icon="inline-start" />
          {m.constantsResetAll}
        </Button>
        <Popup
          kind="question"
          open={ask}
          onOpenChange={setAsk}
          title={m.constantsResetAllQuestion}
          description={m.constantsResetAllText}
          action={m.constantsResetAll}
          cancel={m.cancel}
          destructive
          onAction={() => setChanges({})}
        />
      </section>
      {GROUPS.map((g) => {
        const defs = DEFS.filter((d) => d.group === g && (g !== 'material' || d.material === material))
        const allInGroup = DEFS.filter((d) => d.group === g)
        const nWarn = allInGroup.filter((d) => warn(d)).length
        const nChanged = allInGroup.filter((d) => constants[d.key] !== d.value).length
        const isOpen = open[g] ?? false
        return (
          <section key={g} className="flex flex-col py-3">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((o) => ({ ...o, [g]: !isOpen }))}
              className="flex min-h-11 items-center justify-between gap-2 text-left"
            >
              <span className="font-semibold">{m.groupNames[g as Group]}</span>
              <span className="flex items-center gap-2 text-xs">
                {nWarn > 0 && (
                  <span className="flex items-center gap-1 text-warning">
                    <AlertTriangle className="size-3.5" />
                    {m.warnings(nWarn)}
                  </span>
                )}
                {nChanged > 0 && nWarn === 0 && <span className="text-muted-foreground">{m.changedMark}</span>}
                <ChevronDown className={cn('size-4 text-muted-foreground transition-transform duration-400', isOpen && 'rotate-180')} />
              </span>
            </button>
            {isOpen && (
              <div className="flex flex-col">
                {g === 'material' && (
                  <div className="flex items-center gap-2 pb-2 text-sm">
                    <span className="text-muted-foreground">{m.materialOf}</span>
                    <Popup kind="menu" title={m.materialChoose} checks trigger={<Button variant="outline" size="sm">{material === 'SiO2' ? 'SiO₂' : material}<ChevronDown data-icon="inline-end" /></Button>}>
                      {MATERIALS.map((mat) => (
                        <PopupItem key={mat} checked={mat === material} onSelect={() => setMaterial(mat)}>
                          {mat === 'SiO2' ? 'SiO₂' : mat}
                        </PopupItem>
                      ))}
                    </Popup>
                  </div>
                )}
                {defs.map((d) => (
                  <ConstantRow key={d.key} d={d} value={constants[d.key]} set={set} warning={warn(d)} />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

function ConstantRow({ d, value, set, warning }: { d: ConstDef; value: number; set: (k: string, v: number | null) => void; warning: string | null }) {
  const [text, setText] = useState(shown(d, value))
  const [error, setError] = useState<string | null>(null)
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(shown(d, value))
  }, [d, value])
  const isChanged = value !== d.value
  const source = d.source === 'lit' ? m.sourceLit : d.source === 'model' ? m.sourceModel : formatRef(d.source)
  const name = m.constNames[d.base] ?? d.base
  return (
    <div id={`const-${d.key}`} className="flex flex-col gap-1 border-t py-2">
      {/* Feld, Einheit und Knopf rücken rechts bündig in eine eigene Zeile, wenn dem Namen sonst weniger
          als 10 rem blieben (auf dem Telefon liefe er sonst ins Feld) */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="w-16 shrink-0 text-sm">
          <Tex math={d.tex} />
        </span>
        <span className="min-w-40 flex-1 text-sm">
          <Sub text={name} />
          <span className="block text-xs text-muted-foreground">
            {source}
            {isChanged && <span className="ml-1 text-foreground">· {m.changedMark}</span>}
          </span>
        </span>
        <span className="ml-auto flex items-center gap-2">
          <input
            aria-label={plainSub(name)}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={text}
            onFocus={() => (focused.current = true)}
            onBlur={() => {
              focused.current = false
              setText(shown(d, value))
              setError(null)
            }}
            onChange={(e) => {
              setText(e.target.value)
              // 50 nm · 10⁻⁷ wäre sonst 4,9999…·10⁻⁶ und nicht mehr der Standard
              const v = Number((parseNumber(e.target.value, d.unit) * d.scale).toPrecision(15))
              if (!Number.isFinite(v)) return setError(m.notANumber)
              if (!withinLimits(d.key, v)) return setError(m.limitError(shown(d, d.min), shown(d, d.max)))
              setError(null)
              set(d.key, v)
            }}
            className={cn(
              'h-9 w-28 shrink-0 rounded-md border bg-transparent px-2 text-right font-mono text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/50 md:text-sm',
              warning && 'border-warning',
              error && 'border-destructive',
              isChanged && !warning && 'border-foreground/40',
            )}
          />
          {/* mit eingetipptem Präfix nur die Grundeinheit: „20m“ neben „eV“ statt „meV“ (gilt als 20 meV) */}
          <span className="w-20 shrink-0 text-xs text-muted-foreground">{unitBesideInput(text, d.unit)}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.resetToDefault(shown(d, d.value))}
            className={cn(!isChanged && 'invisible')}
            onClick={() => set(d.key, null)}
          >
            <RotateCcw />
          </Button>
        </span>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {warning && (
        <p className="flex items-start gap-1 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          {/* ein Kasten für den ganzen Satz: die Indizes (μ_min) lägen sonst als eigene Teile daneben */}
          <span><Sub text={warning} /></span>
        </p>
      )}
    </div>
  )
}
