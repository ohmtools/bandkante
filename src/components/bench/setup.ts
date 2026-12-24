import { useState } from 'react'

import { backToTrigger } from '@/components/bench/bench-focus'
import { opened, popupOpened, turned, type Setup } from '@/lib/setup'

export type PopupState = { open: boolean; onOpenChange: (open: boolean) => void }

/** Held above the controls: a turn builds them anew where they move behind the button or back. */
export function useSetup(behind: boolean) {
  const [setup, setSetup] = useState<Setup>({ behind, open: false, popup: null })
  if (setup.behind !== behind) setSetup(turned(setup, behind))
  return {
    open: setup.open,
    onOpenChange: (open: boolean) => setSetup((now) => opened(now, open)),
    popup: (name: string): PopupState => ({
      open: setup.popup === name,
      onOpenChange: (open) => {
        if (!open) backToTrigger()
        setSetup((now) => popupOpened(now, name, open))
      },
    }),
  }
}
