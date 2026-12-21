import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

import { m } from '@/i18n'
import { toast } from '@/lib/ohmtools/toast'

export function PwaPrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  useEffect(() => {
    if (!needRefresh) return
    toast(m.updateReady, {
      duration: Infinity,
      action: { label: m.reload, onClick: () => updateServiceWorker(true) },
      onDismiss: () => setNeedRefresh(false),
    })
  }, [needRefresh, setNeedRefresh, updateServiceWorker])

  return null
}
