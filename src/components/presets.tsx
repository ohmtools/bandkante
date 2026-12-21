import { FlaskConical } from 'lucide-react'

import { Popup, PopupItem } from '@/components/ohmtools/popup'
import { Sub } from '@/components/sub'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { m } from '@/i18n'
import { PRESETS, presetOf } from '@/lib/presets'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'
import type { Params } from '@/sims/types'

/**
 * Knopf in der Kopfleiste (nur Symbol, Name im Tooltip): ein paar klassische Voreinstellungen der
 * Simulation als Menü, die erste ist der Ausgangszustand. Abgehakt ist die, die gerade eingestellt ist.
 */
export function PresetMenu({ sim, params, apply }: { sim: Sim; params: Params; apply: (p: Params) => void }) {
  const current = presetOf(sim, params)
  const texts = m.presetList[sim]
  return (
    <Tooltip>
      <Popup
        kind="menu"
        title={m.presets}
        checks
        align="end"
        trigger={
          <TooltipTrigger render={<Button variant="ghost" size="icon" className="size-[min(2.5rem,40px)] compact:size-9" aria-label={m.presets} />}>
            <FlaskConical />
          </TooltipTrigger>
        }
      >
        {PRESETS[sim].map((p) => {
          const [name, text] = texts[p.id] ?? [p.id, '']
          return (
            <PopupItem key={p.id} checked={p.id === current} onSelect={() => apply({ ...p.params })}>
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span>{name}</span>
                <span className={cn('text-xs text-muted-foreground')}>
                  <Sub text={text} />
                </span>
              </span>
            </PopupItem>
          )
        })}
      </Popup>
      <TooltipContent>{m.presets}</TooltipContent>
    </Tooltip>
  )
}
