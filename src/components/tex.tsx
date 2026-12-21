import { useEffect, useMemo, useState } from 'react'

import { cn } from '@/lib/utils'

type Katex = typeof import('katex').default
type TexProps = { math: string; display?: boolean; className?: string }

let katex: Katex | undefined
let loading: Promise<Katex> | undefined

// After the first paint: 75 KB less on the way to it.
function loadKatex(): Promise<Katex> {
  loading ??= import('@/lib/katex').then(
    (m) => (katex = m.default),
    (e: unknown) => {
      loading = undefined
      throw e
    },
  )
  return loading
}

export function Tex({ math, display = false, className }: TexProps) {
  const [lib, setLib] = useState(katex)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (lib) return
    let alive = true
    loadKatex().then(
      (k) => alive && setLib(k),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [lib])
  const html = useMemo(
    () => lib?.renderToString(math, { displayMode: display, throwOnError: false, strict: false }),
    [lib, math, display],
  )
  // KaTeX's stylesheet lies outside Tailwind's layers and would win, hence the `!`.
  const cls = cn(
    display &&
      'relative block overflow-x-auto overflow-y-hidden rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_.katex-display]:my-2! [&_.katex-display>.katex]:text-left!',
    className,
  )
  // On phones display formulas scroll: focusable, so the keyboard can move them.
  const focus = display ? 0 : undefined
  if (html === undefined) {
    return <span className={cn(cls, failed && 'font-mono')}>{failed && math}</span>
  }
  return <span className={cls} tabIndex={focus} dangerouslySetInnerHTML={{ __html: html }} />
}
