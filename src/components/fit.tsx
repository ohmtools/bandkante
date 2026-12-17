import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * Text, der ganz dasteht oder gar nicht: die erste Fassung aus `texts`, die ganz in den Platz passt,
 * sonst keine (abgeschnittene Namen „Emi…“ sagen nichts). Alle Fassungen liegen übereinander in einer
 * Zelle, unsichtbar bis auf die gewählte; gemessen wird ihre natürliche Breite gegen den Platz, den
 * die Zeile lässt. Die Fassung, die nichts zeigt, behält nur `label` für Screenreader, wenn das
 * Element daneben ihn nicht schon trägt.
 */
export function Fit({ texts, label, className }: { texts: ReactNode[]; label?: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const check = () => {
      const room = el.clientWidth
      const widths = Array.from(el.children, (c) => (c as HTMLElement).offsetWidth).slice(0, texts.length)
      const i = widths.findIndex((w) => w <= room + 0.5)
      setShown(i < 0 ? texts.length : i)
    }
    const ro = new ResizeObserver(check)
    ro.observe(el)
    for (const c of Array.from(el.children)) ro.observe(c)
    check()
    return () => ro.disconnect()
  }, [texts.length])
  return (
    <span ref={box} data-fit className={cn('relative grid min-w-0 overflow-hidden', className)}>
      {texts.map((t, i) => (
        <span key={i} aria-hidden={i !== shown || undefined} className={cn('col-start-1 row-start-1 w-max whitespace-nowrap', i !== shown && 'invisible')}>
          {t}
        </span>
      ))}
      {shown === texts.length && label && <span className="sr-only">{label}</span>}
    </span>
  )
}
