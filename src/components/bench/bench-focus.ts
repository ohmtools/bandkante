import { useEffect, useRef, useState } from 'react'

import { focusedOrHidden } from '@/lib/ohmtools/page-focus'
import { useStep } from '@/lib/ohmtools/steps'

/** The one control of the bench that shows on every step and at every height */
export const theDevice = () => document.querySelector<HTMLElement>('[data-device]')

const hidden = (control: Element) => control.isConnected && control.getClientRects().length === 0

// A low bench leaves out whole rows by container queries, of which only the size tells.
function whenHidden(control: Element, then: () => void): () => void {
  let frame = 0
  const sizes = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    // Not within a turn, in which the bench still measures what fits.
    frame = requestAnimationFrame(() => hidden(control) && then())
  })
  sizes.observe(control)
  return () => {
    cancelAnimationFrame(frame)
    sizes.disconnect()
  }
}

/**
 * To call as a popup of the setup closes. One that a turn has opened anew there, not its trigger, gives the focus
 * to nothing or to all of the setup.
 */
export function backToTrigger() {
  const trigger = [...document.querySelectorAll<HTMLElement>('[data-setup] [data-trigger][aria-expanded=true]')].at(-1)
  if (!trigger) return
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const at = document.activeElement
      if (at !== trigger && (at?.contains(trigger) || at?.closest('[data-closed]'))) trigger.focus({ preventScroll: true })
    }),
  )
}

/** What has the focus loses it with its row: the device gets it then. */
export function useFocusOfHiddenRows() {
  useEffect(() => {
    let stop = () => {}
    const follow = ({ target }: FocusEvent) => {
      stop()
      stop = () => {}
      const control = target as HTMLElement
      if (!control.closest('main')) return
      stop = whenHidden(control, () => {
        if (focusedOrHidden() === control) theDevice()?.focus({ preventScroll: true })
      })
    }
    document.addEventListener('focusin', follow)
    return () => {
      document.removeEventListener('focusin', follow)
      stop()
    }
  }, [])
}

/** Open state of a popup in such a row: it closes with it, or it would hang on nothing. `trigger` is the `ref` of its trigger. */
export function useOpenWhileShown() {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const step = useStep()
  useEffect(() => {
    const button = trigger.current
    if (!open || !button) return
    return whenHidden(button, () => {
      if (button.closest('main')) theDevice()?.focus({ preventScroll: true })
      setOpen(false)
    })
    // Another step may build the trigger anew.
  }, [open, step])
  return { open, setOpen, trigger }
}
