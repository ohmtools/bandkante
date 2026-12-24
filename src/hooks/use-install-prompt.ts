import { useCallback, useEffect, useState } from 'react'

import { isIOS } from '@/lib/platform'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

// iOS has no beforeinstallprompt: `iosHint` asks for instructions instead.
export type InstallPrompt = { canInstall: boolean; install: () => void; iosHint: boolean }

export function useInstallPrompt(): InstallPrompt {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null)
  const [iosHint] = useState(() => isIOS(navigator) && !isStandalone())

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setEvt(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => setEvt(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const install = useCallback(async () => {
    if (!evt) return
    await evt.prompt()
    await evt.userChoice
    setEvt(null)
  }, [evt])

  return { canInstall: evt !== null, install, iosHint }
}
