import { Component } from 'react'

import { focusedOrHidden } from '@/lib/ohmtools/page-focus'

type Props = {
  /** What decides on the controls that are there */
  frame: string | boolean
  /** Whether it looks after this control, asked while that still stands in the page */
  own: (control: HTMLElement) => boolean
  instead: () => HTMLElement | null | undefined
}

type Had = { control: HTMLElement; ring: boolean }

const shown = (one: Element) => one.getClientRects().length > 0

const nameOf = (one: Element) => one.getAttribute('aria-label') ?? one.textContent

const kindOf = (one: Element) => one.getAttribute('role') ?? one.tagName

const topPopup = () => [...document.querySelectorAll(':is([role=dialog], [role=menu]):not([data-closed])')].at(-1)

// Under a popup nothing gets the focus. A field that was open for typing is closed where it is built anew: its
// slider has the same name.
const likeIt = (gone: HTMLElement): HTMLElement | undefined =>
  [...(topPopup() ?? document).querySelectorAll<HTMLElement>('button, [role=slider]')].find(
    (one) => nameOf(one) === nameOf(gone) && (gone instanceof HTMLInputElement || kindOf(one) === kindOf(gone)) && shown(one) && !one.closest('[inert]'),
  )

/**
 * Takes the change of `frame` away or hides the control that has the focus, the same one gets it where it stands now,
 * else `instead`. A class: only `getSnapshotBeforeUpdate` runs while the control is still there.
 */
export class FocusRelay extends Component<Props> {
  override getSnapshotBeforeUpdate({ frame }: Props): Had | null {
    const control = frame === this.props.frame ? null : focusedOrHidden()
    return control && this.props.own(control) ? { control, ring: control.matches(':focus-visible') } : null
  }

  override componentDidUpdate(_props: Props, _state: unknown, had: Had | null) {
    if (!had) return
    // Popups come anew and give the focus back within the next two frames.
    requestAnimationFrame(() => requestAnimationFrame(() => this.pass(had)))
  }

  pass(had: Had) {
    const same = had.control.isConnected ? had.control : likeIt(had.control)
    // It kept the focus, or another one has got it since.
    if (same === had.control && document.activeElement !== document.body) return
    const next = same && shown(same) ? same : this.props.instead()
    next?.focus({ preventScroll: true, ...{ focusVisible: had.ring } })
  }

  override render() {
    return null
  }
}
