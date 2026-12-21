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
import { axisCore, FORBIDDEN, labelSpots, NX, NY, type AxisCore } from '@/lib/mapgrid'
import { QUANTITIES, shownQuantity } from '@/lib/quantities'
import type { Detected } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'
import type { Params, SimUI } from '@/sims/types'

/** Achse der Landkarte: was sie setzt (lib/mapgrid) und wie sie heißt */
type AxisDef = AxisCore & { key: string; label: string; short: string; sym: string; text: (v: number) => string }

function axisDef(sim: Sim, key: string, sign: number, other = ''): AxisDef {
  const core = axisCore(sim, key, other)
  if (sim === 'bipolar' && key === 'UBC') {
    return { ...core, key, label: `${m.axis.voltage} U_BC in V`, short: 'U_BC in V', sym: 'U_BC', text: (v) => `${formatNumber(sign * v)} V` }
  }
  const sp: ParamSpec = spec(sim, key)
  // Größe, Formelzeichen und Einheit wie an jeder Achse (beim pnp und pFET die gespiegelten Zeichen)
  const q = shownQuantity(sp.quantity, sign < 0)
  const short = `${QUANTITIES[q].text} in ${fieldUnit(sp).unit}`
  const label = `${m.quantityNames[q] ?? key} ${short}`
  return { ...core, key, label, short, sym: QUANTITIES[q].text, text: (v) => paramText(sp, v, sp.kind === 'voltage' ? sign : 1) }
}


/** Neutrale Normalfälle (grau) und Durchbrüche (orange) */
const NEUTRAL = new Set(['exhaustion', 'equilibrium', 'ideal', 'active', 'saturation', 'ohm'])
const BREAKDOWN = new Set(['zener', 'zenerAvalanche', 'avalanche', 'thermal', 'punch', 'subDiode'])

/**
 * Landkarte der Effekte: jeder Fall ist ein Gebiet über zwei Parametern. Der rote Punkt ist der
 * aktuelle Zustand und lässt sich ziehen; die Karte verändert nur die zwei Parameter ihrer Achsen.
 * Die Grenzen werden aus den übrigen Parametern berechnet (dieselbe Erkennung wie die Plakette).
 */
export function MapPanel({ ui, axes, setAxes, params, setParams, constants, detected }: { ui: SimUI<unknown>; axes: [string, string]; setAxes: (a: [string, string]) => void; params: Params; setParams: (p: Params, o?: { commit?: boolean }) => void; constants: Constants; detected: Detected }) {
  const sim = ui.sim
  const sign = (sim === 'bipolar' && params.type === 'pnp') || (sim === 'mosfet' && params.type === 'pfet') ? -1 : 1
  const ax = axisDef(sim, axes[0], sign, axes[1])
  const ay = axisDef(sim, axes[1], sign, axes[0])
  const mat = params.material as Material | undefined
  // Der Rest der Parameter bestimmt die Grenzen
  const rest = useMemo(() => {
    const r = { ...params }
    delete r[axes[0]]
    delete r[axes[1]]
    // U_BC als Achse setzt U_CE = U_BE − U_BC: dann bestimmt U_CE die Karte nicht. Mit U_BE allein
    // als Achse bleibt U_CE fest und gehört zum Schlüssel.
    if (sim === 'bipolar' && axes.includes('UBC')) delete r.UCE
    return JSON.stringify(r)
  }, [params, axes, sim])
  const [grid, setGrid] = useState<{ key: string; cells: string[] } | null>(null)
  const gridKey = `${sim}|${axes.join(',')}|${rest}|${JSON.stringify(constants)}`
  // Gerechnet wird im Worker (grob zuerst); eine neue Karte bricht die laufende ab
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
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ W: 300, H: 260 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth, H: Math.max(220, Math.min(420, el.clientWidth * 0.85)) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Farben neu, sobald das Farbschema wechselt (die Klasse .dark am html-Element)
  const [theme, setTheme] = useState(0)
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme((t) => t + 1))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])
  const cells = useMemo(() => grid?.cells ?? [], [grid])
  const labelOf = useCallback((k: string) => (k === FORBIDDEN ? m.mapForbidden : (m.effects[`${sim}.${k}`]?.title ?? k)), [sim])
  const keys = useMemo(() => Array.from(new Set(cells.filter(Boolean))), [cells])
  useEffect(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const dpr = window.devicePixelRatio || 1
    cv.width = size.W * dpr
    cv.height = size.H * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const pal = readPalette()
    ctx.clearRect(0, 0, size.W, size.H)
    const cw = size.W / NX
    const ch = size.H / NY
    const others = [alpha(pal.lime, 0.24), alpha(pal.field, 0.26), alpha(pal.fermi, 0.28)]
    const plain = keys.filter((x) => !NEUTRAL.has(x) && !BREAKDOWN.has(x) && x !== FORBIDDEN)
    const color = (k: string) => (NEUTRAL.has(k) ? alpha(pal.ring, 0.22) : BREAKDOWN.has(k) ? alpha(pal.ho, 0.3) : others[plain.indexOf(k) % 3])
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i]
      if (!k) continue
      const ix = i % NX
      const iy = Math.floor(i / NX)
      // Hier nicht simulierbar (Grenzen der Regler): leer, nur schraffiert (über die Zellen hinweg durchgehende Linien)
      if (k === FORBIDDEN) {
        const x0 = ix * cw
        const y0 = size.H - (iy + 1) * ch
        ctx.save()
        ctx.beginPath()
        ctx.rect(x0, y0, cw + 0.5, ch + 0.5)
        ctx.clip()
        ctx.strokeStyle = alpha(pal.mutedFg, 0.3)
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let d = -size.H; d < size.W; d += 7) {
          if (d + size.H < x0 - 1 || d > x0 + cw + 1 + size.H) continue
          ctx.moveTo(d, size.H)
          ctx.lineTo(d + size.H, 0)
        }
        ctx.stroke()
        ctx.restore()
        continue
      }
      ctx.fillStyle = color(k)
      ctx.fillRect(ix * cw, size.H - (iy + 1) * ch, cw + 0.5, ch + 0.5)
      if (k === 'avalanche') {
        ctx.strokeStyle = alpha(pal.ho, 0.5)
        ctx.beginPath()
        ctx.moveTo(ix * cw, size.H - iy * ch)
        ctx.lineTo((ix + 1) * cw, size.H - (iy + 1) * ch)
        ctx.stroke()
      }
    }
    // Grenzen
    ctx.strokeStyle = alpha(pal.fg, 0.35)
    ctx.lineWidth = 1
    for (let i = 0; i < cells.length; i++) {
      const ix = i % NX
      const iy = Math.floor(i / NX)
      if (ix < NX - 1 && cells[i] !== cells[i + 1]) {
        ctx.beginPath()
        ctx.moveTo((ix + 1) * cw, size.H - iy * ch)
        ctx.lineTo((ix + 1) * cw, size.H - (iy + 1) * ch)
        ctx.stroke()
      }
      if (iy < NY - 1 && cells[i] !== cells[i + NX]) {
        ctx.beginPath()
        ctx.moveTo(ix * cw, size.H - (iy + 1) * ch)
        ctx.lineTo((ix + 1) * cw, size.H - (iy + 1) * ch)
        ctx.stroke()
      }
    }
    // Beschriftung je zusammenhängendem Gebiet (ein Fall kann mehrere haben), dort, wo am meisten
    // Platz um den Text ist: waagrecht, wenn er hineinpasst, sonst senkrecht, sonst keine
    ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = []
    for (const spot of labelSpots(cells, NX, NY, cw, ch, (k) => ctx.measureText(labelOf(k)).width, 7)) {
      const half = spot.vertical ? { w: 7, h: spot.tw / 2 } : { w: spot.tw / 2, h: 7 }
      const r = { x0: spot.x - half.w, y0: size.H - spot.y - half.h, x1: spot.x + half.w, y1: size.H - spot.y + half.h }
      if (placed.some((q) => r.x0 < q.x1 && q.x0 < r.x1 && r.y0 < q.y1 && q.y0 < r.y1)) continue
      placed.push(r)
      ctx.save()
      ctx.translate(spot.x, size.H - spot.y)
      if (spot.vertical) ctx.rotate(-Math.PI / 2)
      ctx.lineWidth = 3
      ctx.strokeStyle = pal.bg
      ctx.strokeText(labelOf(spot.key), 0, 0)
      ctx.fillStyle = pal.fg
      ctx.fillText(labelOf(spot.key), 0, 0)
      ctx.restore()
    }
  }, [cells, keys, size, sim, theme, labelOf])

  const px = ax.toPos(ax.get(params), constants, mat)
  const py = ay.toPos(ay.get(params), constants, mat)
  // der Zeiger, der zieht (ein zweiter Finger nicht)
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
    // Alt+Pfeil ist der Schritt der Anleitung, mit Strg oder ⌘ gehören die Tasten dem Browser
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const d = 1 / 50
    let fx = px
    let fy = py
    if (e.key === 'ArrowRight') fx += d
    else if (e.key === 'ArrowLeft') fx -= d
    else if (e.key === 'ArrowUp') fy += d
    else if (e.key === 'ArrowDown') fy -= d
    else return
    e.preventDefault()
    let p: Params = { ...params }
    p = ax.set(p, ax.fromPos(Math.min(1, Math.max(0, fx)), constants, mat))
    p = ay.set(p, ay.fromPos(Math.min(1, Math.max(0, fy)), constants, mat))
    setParams(p, { commit: true })
  }
  const here = effectText(sim, detected.case, mirroredTexts(sim, params))
  const eff = effectOf(sim, detected.case)
  // y über x, wie „I_C über U_CE“ im Skript
  const pairText = (x: string, y: string) => m.mapPair(axisDef(sim, y, sign).sym, axisDef(sim, x, sign).sym)
  return (
    <div className="flex flex-col gap-3 pb-4">
      {/* ein Menü: jedes Paar, das sich lohnt (src/sims/*.ts, mapPairs) */}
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
              {/* eine Zeile: der Knopf des Telefons legte die Teile sonst mit Abstand nebeneinander */}
              <span className="whitespace-nowrap"><Sub text={pairText(x, y)} /></span>
            </PopupItem>
          ))}
        </Popup>
      </label>
      <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-1 gap-y-1">
      {/* y-Achse: Titel senkrecht, unten der kleinste, oben der größte Wert */}
      <div className="relative" aria-hidden>
        <div
          className="absolute top-0 left-0 flex origin-top-left items-center justify-between gap-2 font-mono text-[11px] leading-4 text-muted-foreground"
          style={{ width: size.H, transform: `translateY(${size.H}px) rotate(-90deg)` }}
        >
          <span className="shrink-0 whitespace-nowrap">{ay.text(ay.fromPos(0, constants, mat))}</span>
          {/* ganz, sonst nur Zeichen und Einheit */}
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
            // nur die Hauptmaustaste (ein Rechtsklick zog sonst den Punkt)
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
          // abgebrochen (System-Geste, verlorene Erfassung): nicht weiter ziehen, sonst zog später
          // schon das Überfahren mit der Maus den Punkt
          onPointerCancel={drop}
          onLostPointerCapture={drop}
        />
        <div
          role="slider"
          tabIndex={0}
          aria-label={m.mapPoint}
          aria-valuetext={plainSub(`${ax.label} ${ax.text(ax.get(params))}, ${ay.label} ${ay.text(ay.get(params))}`)}
          aria-valuenow={Math.round(px * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          onKeyDown={key}
          className="pointer-events-none absolute size-4 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-card bg-red outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          style={{ left: `${px * 100}%`, bottom: `${py * 100}%` }}
        />
        <span className="pointer-events-none absolute -top-3 -translate-x-1/2 rounded-full bg-red px-2 py-0.5 font-mono text-xs whitespace-nowrap text-red-foreground" style={{ left: `${Math.min(88, Math.max(12, px * 100))}%` }}>
          {ax.text(ax.get(params))}
        </span>
        {(!grid || grid.key !== gridKey) && <span className="absolute inset-0 motion-safe:animate-pulse rounded-lg bg-muted/30" aria-hidden />}
      </div>
      {/* x-Achse: links der kleinste, rechts der größte Wert, dazwischen der Titel */}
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
          <span className="size-2 rounded-full bg-red" />
          <Sub text={here?.title ?? detected.case} />
          {eff && <span className="ml-auto font-mono text-xs font-normal text-muted-foreground">{eff.id}</span>}
        </span>
        {here && <p><Sub text={here.text} /></p>}
        {eff && <p className="font-mono text-xs text-muted-foreground">{formatRef(eff.ref)}</p>}
      </div>
    </div>
  )
}
