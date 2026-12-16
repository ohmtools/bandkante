import { BookOpen, ChartLine, Info, Map as MapIcon, Settings2, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Logo } from '@/components/brand'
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
import { SIMS, type Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'

function HeaderButton({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string
  onClick: () => void
  pressed?: boolean
  children: React.ReactNode
}) {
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

export default function App() {
  const installPrompt = useInstallPrompt()
  const [sim, setSim] = useState<Sim>('crystal')
  const [panel, setPanel] = useState<'measure' | 'map' | 'guide' | null>('measure')
  const settingsArea = useArea()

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
        key: 'about',
        icon: Info,
        label: m.about,
        value: <span className="font-mono text-xs">v{__APP_VERSION__}</span>,
        content: <AboutSettings />,
      },
    ],
    [installPrompt],
  )
  const views = useMemo(() => SIMS.map((value) => ({ value, label: SIM_LABEL[value]() })), [])
  const toggle = (p: 'measure' | 'map' | 'guide') => setPanel((c) => (c === p ? null : p))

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
            <HeaderButton label={m.measurement} pressed={panel === 'measure'} onClick={() => toggle('measure')}>
              <ChartLine />
            </HeaderButton>
            <HeaderButton label={m.map} pressed={panel === 'map'} onClick={() => toggle('map')}>
              <MapIcon />
            </HeaderButton>
            <HeaderButton label={m.guide} pressed={panel === 'guide'} onClick={() => toggle('guide')}>
              <BookOpen />
            </HeaderButton>
            <HeaderButton label={m.settings} onClick={settingsArea.toggle}>
              <SlidersHorizontal />
            </HeaderButton>
          </>
        }
      >
        <Views value={sim} onValueChange={setSim} items={views} label={m.simsLabel} />
        <div className="flex min-h-0 flex-1 flex-col" />
        <Panel open={panel === 'measure'} onClose={() => setPanel(null)} title={m.measurement} closeLabel={m.close} backLabel={m.back}>
          <div />
        </Panel>
        <Panel open={panel === 'map'} onClose={() => setPanel(null)} title={m.map} closeLabel={m.close} backLabel={m.back}>
          <div />
        </Panel>
        <Panel open={panel === 'guide'} onClose={() => setPanel(null)} title={m.guide} closeLabel={m.close} backLabel={m.back}>
          <div />
        </Panel>
        <Area
          open={settingsArea.open}
          onClose={settingsArea.hide}
          title={m.settings}
          sections={sections}
          closeLabel={m.close}
          backLabel={m.back}
        />
      </AppShell>
      <PwaPrompt />
    </TooltipProvider>
  )
}
