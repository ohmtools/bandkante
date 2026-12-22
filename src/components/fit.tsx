import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

// All versions lie invisibly on top of each other, so each can be measured at its natural width.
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
