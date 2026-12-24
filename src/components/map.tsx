import { ChevronDown } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

import { Fit } from '@/components/fit'
import { Sub } from '@/components/sub'
import { formatRef } from '@/components/bench/fields'
import { paramText } from '@/components/bench/controls'
import { Popup, PopupItem } from '@/components/ohmtools/popup'
import { effectText, m } from '@/i18n'
import type { Constants, Material } from '@/lib/constants'
import { readPalette, alpha } from '@/lib/draw/common'
import { effectOf, mirroredTexts } from '@/lib/effects'
import { formatNumber, plainSub } from '@/lib/format'
import { fieldUnit, spec, type ParamSpec } from '@/lib/params'
import { mapClient } from '@/lib/compute'
import { axisCore, CASE_COLORS, cellEdges, FORBIDDEN, HATCHED, labelSpots, NX, NY, stepAxis, type AxisCore, type LabelSpot, type MapColor } from '@/lib/mapgrid'
import { QUANTITIES, shownQuantity } from '@/lib/quantities'
import type { Detected } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'
import type { Params, SimUI } from '@/sims/types'

type AxisDef = AxisCore & { key: string; name: string; label: string; short: string; sym: string; text: (v: number) => string }

function axisDef(sim: Sim, key: string, sign: number, other = ''): AxisDef {
  const core = axisCore(sim, key, other)
  if (sim === 'bipolar' && key === 'UBC') {
    return { ...core, key, name: `${m.axis.voltage} U_BC`, label: `${m.axis.voltage} U_BC in V`, short: 'U_BC in V', sym: 'U_BC', text: (v) => `${formatNumber(sign * v)} V` }
  }
  const sp: ParamSpec = spec(sim, key)
  const q = shownQuantity(sp.quantity, sign < 0)
  const name = `${m.quantityNames[q] ?? key} ${QUANTITIES[q].text}`
  const unit = fieldUnit(sp).unit
  return { ...core, key, name, label: `${name} in ${unit}`, short: `${QUANTITIES[q].text} in ${unit}`, sym: QUANTITIES[q].text, text: (v) => paramText(sp, v, sp.kind === 'voltage' ? sign : 1) }
}

function blank(cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D): { W: number; H: number; dpr: number } {
  const dpr = window.devicePixelRatio || 1
  // The border of the box makes the canvas lower than `size.H`; a scaled picture would blur the edges.
  const W = cv.clientWidth
  const H = cv.clientHeight
  cv.width = Math.round(W * dpr)
  cv.height = Math.round(H * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { W, H, dpr }
}

export function MapPanel({ ui, axes, setAxes, params, setParams, constants, detected }: { ui: SimUI<unknown>; axes: [string, string]; setAxes: (a: [string, string]) => void; params: Params; setParams: (p: Params, o?: { commit?: boolean }) => void; constants: Constants; detected: Detected }) {
  const sim = ui.sim
  const sign = (sim === 'bipolar' && params.type === 'pnp') || (sim === 'mosfet' && params.type === 'pfet') ? -1 : 1
  const ax = axisDef(sim, axes[0], sign, axes[1])
  const ay = axisDef(sim, axes[1], sign, axes[0])
  const mat = params.material as Material | undefined
  const rest = useMemo(() => {
    const r = { ...params }
    delete r[axes[0]]
    delete r[axes[1]]
    // With U_BC as an axis, U_CE follows from it (U_CE = U_BE − U_BC) and does not set the map.
    if (sim === 'bipolar' && axes.includes('UBC')) delete r.UCE
    return JSON.stringify(r)
  }, [params, axes, sim])
  const [grid, setGrid] = useState<{ key: string; cells: string[] } | null>(null)
  const gridKey = `${sim}|${axes.join(',')}|${rest}|${JSON.stringify(constants)}`
  useEffect(() => {
    const job = { sim, axes, params: { ...params, ...(JSON.parse(rest) as Params) }, constants }
    const timer = window.setTimeout(() => {
      stop = mapClient.start(job, (cells) => setGrid({ key: gridKey, cells }))
    }, 30)
    let stop = () => {}
    return () => {
      window.clearTimeout(timer)
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridKey])

  const canvas = useRef<HTMLCanvasElement>(null)
  const names = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ W: 300, H: 260 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth, H: Math.round(Math.max(220, Math.min(420, el.clientWidth * 0.85))) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [theme, setTheme] = useState(0)
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme((t) => t + 1))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])
  const cells = useMemo(() => grid?.cells ?? [], [grid])
  const labelOf = useCallback((k: string) => (k === FORBIDDEN ? m.mapForbidden : (m.effects[`${sim}.${k}`]?.title ?? k)), [sim])
  useEffect(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const { W, H, dpr } = blank(cv, ctx)
    const pal = readPalette()
    const xs = cellEdges(NX, cv.width).map((x) => x / dpr)
    const ys = cellEdges(NY, cv.height).map((y) => y / dpr)
    const fills: Record<MapColor, string> = {
      neutral: alpha(pal.ring, 0.22),
      breakdown: alpha(pal.ho, 0.3),
      'strong breakdown': alpha(pal.ho, 0.45),
      lime: alpha(pal.lime, 0.24),
      'strong lime': alpha(pal.lime, 0.4),
      teal: alpha(pal.field, 0.26),
      'strong teal': alpha(pal.field, 0.48),
      violet: alpha(pal.fermi, 0.28),
      'strong violet': alpha(pal.fermi, 0.45),
      blue: alpha(pal.el, 0.28),
      'strong blue': alpha(pal.el, 0.45),
    }
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i]
      if (!k) continue
      const ix = i % NX
      const iy = Math.floor(i / NX)
      const [x0, x1, y0, y1] = [xs[ix], xs[ix + 1], ys[NY - 1 - iy], ys[NY - iy]]
      if (k === FORBIDDEN) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(x0, y0, x1 - x0, y1 - y0)
        ctx.clip()
        ctx.strokeStyle = alpha(pal.mutedFg, 0.3)
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let d = -H; d < W; d += 7) {
          if (d + H < x0 - 1 || d > x1 + 1 + H) continue
          ctx.moveTo(d, H)
          ctx.lineTo(d + H, 0)
        }
        ctx.stroke()
        ctx.restore()
        continue
      }
      ctx.fillStyle = fills[CASE_COLORS[sim][k]]
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
      if (HATCHED.has(k)) {
        ctx.strokeStyle = alpha(pal.ho, 0.5)
        ctx.beginPath()
        ctx.moveTo(x0, y1)
        ctx.lineTo(x1, y0)
        ctx.stroke()
      }
    }
    ctx.strokeStyle = alpha(pal.fg, 0.35)
    ctx.lineWidth = 1
    for (let i = 0; i < cells.length; i++) {
      const ix = i % NX
      const iy = Math.floor(i / NX)
      const [x0, x1, y0, y1] = [xs[ix], xs[ix + 1], ys[NY - 1 - iy], ys[NY - iy]]
      if (ix < NX - 1 && cells[i] !== cells[i + 1]) {
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x1, y0)
        ctx.stroke()
      }
      if (iy < NY - 1 && cells[i] !== cells[i + NX]) {
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y0)
        ctx.stroke()
      }
    }
  }, [cells, size, sim, theme])

  const px = ax.toPos(ax.get(params), constants, mat)
  const py = ay.toPos(ay.get(params), constants, mat)
  const placed = useRef<{ cells: string[]; W: number; H: number; spots: LabelSpot[] } | null>(null)
  useEffect(() => {
    const cv = names.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const { W, H } = blank(cv, ctx)
    const pal = readPalette()
    ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const last = placed.current
    const before = last && last.cells === cells && last.W === W && last.H === H ? last.spots : []
    const spots = labelSpots(cells, NX, NY, W / NX, H / NY, (k) => ctx.measureText(labelOf(k)).width, 7, { x: px * W, y: py * H, r: 9 }, before)
    placed.current = { cells, W, H, spots }
    for (const spot of spots) {
      ctx.save()
      ctx.translate(spot.x, H - spot.y)
      if (spot.vertical) ctx.rotate(-Math.PI / 2)
      ctx.lineWidth = 3
      ctx.strokeStyle = pal.bg
      ctx.strokeText(labelOf(spot.key), 0, 0)
      ctx.fillStyle = pal.fg
      ctx.fillText(labelOf(spot.key), 0, 0)
      ctx.restore()
    }
  }, [cells, size, theme, labelOf, px, py])

  // The pointer that drags: a second finger must not.
  const dragging = useRef<number | null>(null)
  const setFrom = (e: PointerEvent) => {
    const r = canvas.current?.getBoundingClientRect()
    if (!r) return
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const fy = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))
    let p: Params = { ...params }
    p = ax.set(p, ax.fromPos(fx, constants, mat))
    p = ay.set(p, ay.fromPos(fy, constants, mat))
    setParams(p)
  }
  const drop = (e: PointerEvent) => {
    if (dragging.current === e.pointerId) dragging.current = null
  }
  const key = (e: KeyboardEvent) => {
    // Alt+arrow steps the guide; with Ctrl or ⌘ the keys belong to the browser.
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const d = 1 / 50
    let p: Params
    if (e.key === 'ArrowRight') p = stepAxis(ax, params, d, constants, mat)
    else if (e.key === 'ArrowLeft') p = stepAxis(ax, params, -d, constants, mat)
    else if (e.key === 'ArrowUp') p = stepAxis(ay, params, d, constants, mat)
    else if (e.key === 'ArrowDown') p = stepAxis(ay, params, -d, constants, mat)
    else return
    e.preventDefault()
    setParams(p, { commit: true })
  }
  const here = effectText(sim, detected.case, mirroredTexts(sim, params))
  const eff = effectOf(sim, detected.case)
  const pairText = (x: string, y: string) => m.mapPair(axisDef(sim, y, sign).sym, axisDef(sim, x, sign).sym)
  return (
    <div className="flex flex-col gap-3 pb-4">
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        {m.mapAxesTitle}
        <Popup
          kind="menu"
          title={m.mapAxesTitle}
          checks
          trigger={
            <button type="button" className="flex h-9 min-w-0 items-center gap-1 rounded-md border px-2 text-left text-sm text-foreground hover:bg-accent">
              <span className="whitespace-nowrap"><Sub text={pairText(axes[0], axes[1])} /></span>
              <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
            </button>
          }
        >
          {ui.mapPairs.map(([x, y]) => (
            <PopupItem key={`${x}|${y}`} checked={axes[0] === x && axes[1] === y} onSelect={() => setAxes([x, y])}>
              {/* One element: the row on phones would space the parts apart. */}
              <span className="whitespace-nowrap"><Sub text={pairText(x, y)} /></span>
            </PopupItem>
          ))}
        </Popup>
      </label>
      <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-1 gap-y-1">
      <div className="relative" aria-hidden>
        <div
          className="absolute top-0 left-0 flex origin-top-left items-center justify-between gap-2 font-mono text-[11px] leading-4 text-muted-foreground"
          style={{ width: size.H, transform: `translateY(${size.H}px) rotate(-90deg)` }}
        >
          <span className="shrink-0 whitespace-nowrap">{ay.text(ay.fromPos(0, constants, mat))}</span>
          <Fit texts={[<><Sub text={ay.label} /> →</>, <><Sub text={ay.short} /> →</>]} className="font-sans" />
          <span className="shrink-0 whitespace-nowrap">{ay.text(ay.fromPos(1, constants, mat))}</span>
        </div>
      </div>
      <div ref={box} className="relative w-full rounded-lg border bg-card" style={{ height: size.H }}>
        <canvas
          ref={canvas}
          className="absolute inset-0 size-full touch-none rounded-lg"
          role="img"
          aria-label={plainSub(m.mapDescription(ax.label, ay.label, here?.title ?? detected.case))}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return
            if (dragging.current !== null) return
            dragging.current = e.pointerId
            e.currentTarget.setPointerCapture(e.pointerId)
            setFrom(e)
          }}
          onPointerMove={(e) => dragging.current === e.pointerId && setFrom(e)}
          onPointerUp={(e) => {
            if (dragging.current !== e.pointerId) return
            dragging.current = null
            setParams({}, { commit: true })
          }}
          // After a cancelled gesture mere hovering would go on dragging the point.
          onPointerCancel={drop}
          onLostPointerCapture={drop}
        />
        <canvas ref={names} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
        <div
          role="slider"
          tabIndex={0}
          aria-label={m.mapPoint}
          aria-valuetext={plainSub(`${ax.name} ${ax.text(ax.get(params))}, ${ay.name} ${ay.text(ay.get(params))}`)}
          aria-valuenow={Math.round(px * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          onKeyDown={key}
          className="pointer-events-none absolute size-4 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-card bg-red forced-color-adjust-none outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          style={{ left: `${px * 100}%`, bottom: `${py * 100}%` }}
        />
        <span className="pointer-events-none absolute -top-3 -translate-x-1/2 rounded-full bg-red px-2 py-0.5 font-mono text-xs whitespace-nowrap text-red-foreground" style={{ left: `${Math.min(88, Math.max(12, px * 100))}%` }}>
          {ax.text(ax.get(params))}
        </span>
        {(!grid || grid.key !== gridKey) && <span className="absolute inset-0 motion-safe:animate-pulse rounded-lg bg-muted/30" aria-hidden />}
      </div>
      <span aria-hidden />
      <div aria-hidden className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
        <span className="shrink-0 whitespace-nowrap">{ax.text(ax.fromPos(0, constants, mat))}</span>
        <Fit texts={[<><Sub text={ax.label} /> →</>, <><Sub text={ax.short} /> →</>]} className="font-sans" />
        <span className="shrink-0 whitespace-nowrap">{ax.text(ax.fromPos(1, constants, mat))}</span>
      </div>
      </div>
      <div className="flex flex-col gap-1 rounded-lg border bg-card p-3" aria-live="polite">
        <span className="text-xs text-muted-foreground">{m.youAreHere}</span>
        <span className={cn('flex items-center gap-2 font-semibold')}>
          <span className="size-2 rounded-full bg-red forced-color-adjust-none" />
          <Sub text={here?.title ?? detected.case} />
          {eff && <span className="ml-auto font-mono text-xs font-normal text-muted-foreground">{eff.id}</span>}
        </span>
        {here && <p><Sub text={here.text} /></p>}
        {eff && <p className="font-mono text-xs text-muted-foreground">{formatRef(eff.ref)}</p>}
      </div>
    </div>
  )
}
