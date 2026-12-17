import { Check, ChevronDown, Ghost, RotateCcw, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { paramText } from '@/components/bench/controls'
import { Popup } from '@/components/ohmtools/popup'
import { Tex } from '@/components/tex'
import { Button } from '@/components/ui/button'
import { m } from '@/i18n'
import type { Constants } from '@/lib/constants'
import { toast } from '@/lib/ohmtools/toast'
import { PARAMS } from '@/lib/params'
import { QUANTITIES, shownQuantity } from '@/lib/quantities'
import { addShadow, constantChanges, differingParams, findShadow, MAX_SHADOWS, SHADOW_COLORS, SHADOW_VAR, settingsKey, type Shadow, type ShadowColor } from '@/lib/shadows'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'
import type { Params } from '@/sims/types'

/** Farbpunkt eines Schattens */
function Dot({ color, className }: { color: ShadowColor; className?: string }) {
  return <span aria-hidden className={cn('inline-block size-3 shrink-0 rounded-full', className)} style={{ background: `var(--${SHADOW_VAR[color]})` }} />
}

/** Was ein Schatten anders hat als die aktuellen Einstellungen: Formelzeichen und Wert */
function Differences({ sim, shadow, params, constants }: { sim: Sim; shadow: Shadow; params: Params; constants: Constants }) {
  const keys = differingParams(shadow, params)
  const otherConstants = settingsKey({}, shadow.constants) !== settingsKey({}, constantChanges(constants))
  const parts: ReactNode[] = []
  for (const k of keys) {
    const v = shadow.params[k]
    const sp = PARAMS[sim].find((p) => p.key === k)
    if (k === 'lamp') parts.push(m.lampPlace)
    else if (k === 'cut') parts.push(m.cutPlace)
    else if (k === 'material') parts.push(String(v))
    else if (k === 'metal') parts.push(v ? m.metal : m.pRegion)
    else if (k === 'type') parts.push(v === 'nfet' ? 'nFET' : v === 'pfet' ? 'pFET' : String(v))
    else if (sp && typeof v === 'number') {
      // Spannungen beim pnp/pFET wie auf der Werkbank mit Vorzeichen
      const sg = sp.kind === 'voltage' ? (shadow.params.type === 'pnp' || shadow.params.type === 'pfet' ? -1 : 1) : 1
      parts.push(
        <span className="whitespace-nowrap">
          <Tex math={QUANTITIES[shownQuantity(sp.quantity, shadow.params.type === 'pnp' || shadow.params.type === 'pfet')].tex} /> ={' '}
          <span className="font-mono">{paramText(sp, v, sg)}</span>
        </span>,
      )
    }
  }
  if (otherConstants) parts.push(m.shadowOtherConstants)
  if (parts.length === 0) return <span className="text-muted-foreground">{m.shadowSame}</span>
  return (
    <span className="flex flex-wrap gap-x-2 gap-y-0.5">
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 ? ',' : ''}
        </span>
      ))}
    </span>
  )
}

/**
 * „Schatten“ und daneben das Dropdown. Ein Tippen auf „Schatten“ friert die aktuellen Einstellungen
 * als neuen Schatten ein (nie zwei mit denselben Einstellungen); im Dropdown je Schatten die Farbe,
 * Einstellungen anwenden und löschen.
 */
export function ShadowControl({
  sim,
  shadows,
  setShadows,
  params,
  setParams,
  constants,
  setConstantChanges,
}: {
  sim: Sim
  shadows: readonly Shadow[]
  setShadows: (list: Shadow[]) => void
  params: Params
  setParams: (p: Params) => void
  constants: Constants
  /** Abweichungen der Konstanten setzen: ein Schatten bringt seine mit */
  setConstantChanges: (c: Record<string, number>) => void
}) {
  const [picking, setPicking] = useState<string | null>(null)
  const existing = findShadow(shadows, params, constants)
  const full = shadows.length >= MAX_SHADOWS
  const add = () => {
    const r = addShadow(shadows, params, constants, `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`)
    if (r.reason === 'duplicate') toast(m.shadowExists)
    else if (r.reason === 'full') toast(m.shadowsFull(MAX_SHADOWS))
    else setShadows(r.list)
  }
  const recolor = (id: string, color: ShadowColor) => setShadows(shadows.map((s) => (s.id === id ? { ...s, color } : s)))
  const remove = (id: string) => setShadows(shadows.filter((s) => s.id !== id))
  // Die Einstellungen eines Schattens sind Parameter und Konstanten
  const apply = (s: Shadow) => {
    setParams(s.params)
    if (settingsKey({}, s.constants) !== settingsKey({}, constantChanges(constants))) setConstantChanges({ ...s.constants })
  }
  return (
    <div className="ml-auto flex shrink-0 items-center compact:ml-0">
      <Button
        variant="outline"
        size="sm"
        aria-label={m.shadow}
        aria-disabled={!!existing || full}
        title={existing ? m.shadowExists : full ? m.shadowsFull(MAX_SHADOWS) : m.shadowTip}
        className={cn('rounded-r-none border-r-0', (existing || full) && 'text-muted-foreground')}
        onClick={add}
      >
        <Ghost data-icon="inline-start" />
        {/* Telefon (auch quer, wo die Linse eine halbe Breite hat): nur das Zeichen */}
        <span className="hidden compact:inline short:hidden">{m.shadow}</span>
      </Button>
      <Popup
        kind="popover"
        title={m.shadowList}
        titleHidden
        align="end"
        side="bottom"
        className="w-[min(24rem,calc(100vw-2rem))]"
        trigger={
          <Button variant="outline" size="sm" aria-label={m.shadowList} className="gap-1 rounded-l-none px-2">
            {shadows.length > 0 && (
              <span className="flex -space-x-1">
                {shadows.slice(0, 3).map((s) => (
                  <Dot key={s.id} color={s.color} className="size-2.5 ring-1 ring-background" />
                ))}
              </span>
            )}
            <ChevronDown className="text-muted-foreground" />
          </Button>
        }
      >
        <div className="flex flex-col gap-2">
          <div className="flex h-6 items-center justify-between">
            <span className="text-base font-semibold">{m.shadow}</span>
            {shadows.length > 1 && (
              <Button variant="ghost" size="sm" onClick={() => setShadows([])}>
                {m.shadowDeleteAll}
              </Button>
            )}
          </div>
          {shadows.length === 0 && <p className="text-muted-foreground">{m.shadowEmpty}</p>}
          <ul className="flex flex-col">
            {shadows.map((s, i) => {
              const same = existing?.id === s.id
              return (
                <li key={s.id} className="flex flex-col border-t py-1.5 first:border-t-0">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${m.shadowColor}: ${m.shadowColors[s.color]}`}
                      aria-expanded={picking === s.id}
                      onClick={() => setPicking(picking === s.id ? null : s.id)}
                      className="shrink-0"
                    >
                      <Dot color={s.color} className="size-4" />
                    </Button>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-xs text-muted-foreground">{m.shadowName(i + 1)}</span>
                      <Differences sim={sim} shadow={s} params={params} constants={constants} />
                    </div>
                    <Button variant="ghost" size="icon" aria-label={m.shadowApply} title={m.shadowApply} disabled={same} onClick={() => apply(s)}>
                      <RotateCcw />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={m.shadowDelete} title={m.shadowDelete} onClick={() => remove(s.id)}>
                      <Trash2 />
                    </Button>
                  </div>
                  {picking === s.id && (
                    <div role="radiogroup" aria-label={m.shadowColor} className="flex flex-wrap gap-1 pt-1 pl-10">
                      {SHADOW_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          role="radio"
                          aria-checked={s.color === c}
                          aria-label={m.shadowColors[c]}
                          title={m.shadowColors[c]}
                          onClick={() => recolor(s.id, c)}
                          className="grid size-8 place-items-center rounded-full hover:bg-accent"
                        >
                          <span className="grid size-5 place-items-center rounded-full" style={{ background: `var(--${SHADOW_VAR[c]})` }}>
                            {s.color === c && <Check className="size-3.5 text-background" strokeWidth={3} />}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </Popup>
    </div>
  )
}
