import { useId, useLayoutEffect, useRef, useState } from 'react'

import { currentStep, SHORT_QUERY } from '@/lib/ohmtools/steps'
import { cn } from '@/lib/utils'

// A copy of public/logo.svg, drawn here so it needs no request.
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

export function Brand({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-heading font-semibold', className)}>
      <Logo className="size-6" />
      {name}
      <span className="font-mono text-xs font-normal text-muted-foreground">v{__APP_VERSION__}</span>
    </span>
  )
}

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
      const logoWidth = Array.from(brand.children)
        .filter((c) => c !== name)
        .reduce((w, c) => w + c.getBoundingClientRect().width + gap, 0)
      // Sideways the shell keeps the tabs in this row. Their content counts: squeezed, they would slide
      // under the buttons. Compact it moves them to a second row by its own sum, which has to match here:
      // without the overhang of the buttons (-mr-2) and rounded.
      const tabs = currentStep() === 'compact' ? row.parentElement?.querySelector<HTMLElement>('[role=tablist]') : null
      const between = matchMedia(SHORT_QUERY).matches
        ? Array.from(row.children)
            .filter((c) => c !== brand && c !== actions && c.getClientRects().length > 0)
            .reduce((w, c) => w + Math.max(c.getBoundingClientRect().width, c.scrollWidth) + rowGap, 0)
        : tabs
          ? tabs.offsetWidth + 1 + 2 * rowGap - parseFloat(getComputedStyle(actions).marginRight) + 2
          : 0
      const room = actions.getBoundingClientRect().left - rowGap - brand.getBoundingClientRect().left - logoWidth - between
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
