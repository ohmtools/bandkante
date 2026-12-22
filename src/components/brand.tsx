import { useId, useLayoutEffect, useRef, useState } from 'react'

import { currentStep, SHORT_QUERY } from '@/lib/ohmtools/steps'
import { cn } from '@/lib/utils'

/**
 * Das Logo der App (`public/logo.svg`, hier gezeichnet, damit es ohne Abruf da ist): das Zeichen
 * ohne Hintergrund, auf es beschnitten. Die Tinte ist die Textfarbe mit Licht von oben auf beiden
 * Gründen (das hellere Ende ist oben), der Schatten ist auf dem hellen schwächer.
 */
export function Logo({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg aria-hidden viewBox='78 76 356 356' className={cn('size-7 shrink-0', className)}>
      <defs>
        <linearGradient id={`${id}ink`} gradientUnits='userSpaceOnUse' x1='0' y1='96' x2='0' y2='416'>
          <stop offset='0' stopColor='currentColor' className='[stop-opacity:0.8] dark:[stop-opacity:1]' />
          <stop offset='1' stopColor='currentColor' className='dark:[stop-opacity:0.86]' />
        </linearGradient>
        <linearGradient id={`${id}dim`} gradientUnits='userSpaceOnUse' x1='0' y1='96' x2='0' y2='416'>
          <stop offset='0' stopColor='currentColor' className='[stop-opacity:0.5] dark:[stop-opacity:0.7]' />
          <stop offset='1' stopColor='currentColor' className='[stop-opacity:0.6] dark:[stop-opacity:0.56]' />
        </linearGradient>
        <linearGradient id={`${id}red`} x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor='#F04444' />
          <stop offset='1' stopColor='#C81E1E' />
        </linearGradient>
        <linearGradient id={`${id}orange`} x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor='#FB923C' />
          <stop offset='1' stopColor='#EA580C' />
        </linearGradient>
        <linearGradient id={`${id}blue`} x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor='#4C8DF6' />
          <stop offset='1' stopColor='#1D4ED8' />
        </linearGradient>
      </defs>
      <g transform='translate(0 -12)' fill='none' strokeLinecap='round'>
        <g className='opacity-[0.14] dark:opacity-[0.32]' transform='translate(0 8)'>
          <path d='M112 176H190C246 176 266 256 322 256H400' stroke='#000000' strokeWidth='36' />
          <circle cx='112' cy='176' r='30' fill='#000000' />
          <circle cx='400' cy='256' r='30' fill='#000000' />
          <circle cx='340' cy='202' r='22' fill='#000000' />
        </g>
        <path d='M112 296H190C246 296 266 376 322 376H400' stroke={`url(#${id}dim)`} strokeWidth='20' />
        <path d='M112 176H190C246 176 266 256 322 256H400' stroke={`url(#${id}ink)`} strokeWidth='36' />
        <circle cx='112' cy='176' r='30' fill={`url(#${id}ink)`} />
        <circle cx='400' cy='256' r='30' fill={`url(#${id}red)`} />
        <circle cx='340' cy='202' r='22' fill={`url(#${id}blue)`} />
        <circle cx='172' cy='342' r='16' stroke={`url(#${id}orange)`} strokeWidth='11' />
      </g>
    </svg>
  )
}

/**
 * Logo, Name und Version, unter „Über“ in den Einstellungen. Die Version zeigt, welchen Stand ein
 * Browser ausliefert.
 */
export function Brand({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-heading font-semibold', className)}>
      <Logo className="size-6" />
      {name}
      <span className="font-mono text-xs font-normal text-muted-foreground">v{__APP_VERSION__}</span>
    </span>
  )
}

/**
 * Der Name neben dem Logo. Auf dem Telefon (und in einem schmalen Fenster) weicht der linke Teil des
 * Headers den Knöpfen (ohmtools/design, „App shell“): reicht der Platz nicht für den ganzen Namen, steht nur das Logo da
 * statt eines abgeschnittenen „Bandk…“, das sich mit dem ersten Knopf berührt. Der Name bleibt für
 * Bildschirmleser im `<h1>` der Shell.
 */
export function BrandName({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [fits, setFits] = useState(true)
  useLayoutEffect(() => {
    const name = ref.current
    const brand = name?.parentElement
    const row = brand?.parentElement
    const actions = row?.lastElementChild
    if (!name || !brand || !row || !actions || actions === brand) return
    const measure = () => {
      const gap = parseFloat(getComputedStyle(brand).columnGap) || 0
      const rowGap = parseFloat(getComputedStyle(row).columnGap) || 0
      // alles im linken Teil außer dem Namen (das Logo)
      const before = Array.from(brand.children)
        .filter((c) => c !== name)
        .reduce((w, c) => w + c.getBoundingClientRect().width + gap, 0)
      // quer (niedrig) auch, was zwischen ihm und den Knöpfen steht (die Tabs der Simulationen mit dem
      // Strich davor), mit der Breite seines Inhalts: zu eng geworden, schrumpfte es und läge unter den
      // Knöpfen. Hochkant dasselbe, bevor AppShell die Tabs in eine zweite Zeile setzt (auch wenn sie dort
      // gerade stehen), nach deren Rechnung: ohne den Überstand der Knöpfe (-mr-2), gerundet. Breit steht
      // die Zeitsteuerung im Header; dort weicht sie statt des Namens.
      const tabs = currentStep() === 'compact' ? row.parentElement?.querySelector<HTMLElement>('[role=tablist]') : null
      const between = matchMedia(SHORT_QUERY).matches
        ? Array.from(row.children)
            .filter((c) => c !== brand && c !== actions && c.getClientRects().length > 0)
            .reduce((w, c) => w + Math.max(c.getBoundingClientRect().width, c.scrollWidth) + rowGap, 0)
        : tabs
          ? tabs.offsetWidth + 1 + 2 * rowGap - parseFloat(getComputedStyle(actions).marginRight) + 2
          : 0
      const room = actions.getBoundingClientRect().left - rowGap - brand.getBoundingClientRect().left - before - between
      setFits(name.scrollWidth <= room + 0.5)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(row)
    ro.observe(actions)
    for (const c of Array.from(row.children)) if (c !== brand && c !== actions) ro.observe(c)
    measure()
    void document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [])
  return (
    <span
      ref={ref}
      aria-hidden={!fits || undefined}
      className={cn('font-heading text-base font-semibold whitespace-nowrap', !fits && 'pointer-events-none invisible absolute top-0 left-0')}
    >
      {text}
    </span>
  )
}
