import { ChevronDown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

import { Sub } from '@/components/sub'
import { formatRef } from '@/components/bench/fields'
import { paramText } from '@/components/bench/controls'
import { Popup, PopupItem } from '@/components/ohmtools/popup'
import { getLocale, m } from '@/i18n'
import type { Constants, Material } from '@/lib/constants'
import { readPalette, alpha } from '@/lib/draw/common'
import { effectOf } from '@/lib/effects'
import { formatNumber, plainSub } from '@/lib/format'
import { spec, type ParamSpec } from '@/lib/params'
import { voltageMap } from '@/lib/sims/common'
import type { Detected } from '@/lib/sims/common'
import type { Sim } from '@/lib/sims'
import { cn } from '@/lib/utils'
import type { Params, SimUI } from '@/sims/types'

const NX = 48
const NY = 32

/** Reihenfolge der Zellen: erst jede 8., dann jede 4., 2. und zuletzt jede Zelle */
function mapOrder(nx: number, ny: number): number[] {
  const out: number[] = []
  const seen = new Uint8Array(nx * ny)
  for (const step of [8, 4, 2, 1]) {
    for (let iy = 0; iy < ny; iy += step) {
      for (let ix = 0; ix < nx; ix += step) {
        const k = iy * nx + ix
        if (!seen[k]) {
          seen[k] = 1
          out.push(k)
        }
      }
    }
  }
  return out
}

/** Noch nicht gerechnete Zellen nehmen den Fall der nächsten groben Zelle links unten */
function fillFromCoarse(cells: string[], known: Uint8Array, nx: number): string[] {
  const out = cells.slice()
  for (let k = 0; k < out.length; k++) {
    if (known[k]) continue
    const ix = k % nx
    const iy = Math.floor(k / nx)
    for (const step of [2, 4, 8]) {
      const c = (iy - (iy % step)) * nx + (ix - (ix % step))
      if (known[c]) {
        out[k] = cells[c]
        break
      }
    }
  }
  return out
}

/** Achse der Landkarte: Parameter oder U_BC beim Transistor (U_CE = U_BE − U_BC) */
type AxisDef = { key: string; label: string; fromPos: (p: number, c: Constants, mat?: Material) => number; toPos: (v: number, c: Constants, mat?: Material) => number; get: (p: Params) => number; set: (p: Params, v: number) => Params; text: (v: number) => string }

const UBC_MAP = voltageMap(0.9, 1, 10, 2)

function axisDef(sim: Sim, key: string, sign: number, other = ''): AxisDef {
  if (sim === 'bipolar' && key === 'UBC') {
    return {
      key,
      label: `${m.axis.voltage} U_BC`,
      fromPos: (p) => UBC_MAP.toU(2 * p - 1),
      toPos: (v) => (UBC_MAP.toS(v) + 1) / 2,
      get: (p) => (p.UBE as number) - (p.UCE as number),
      set: (p, v) => ({ ...p, UCE: (p.UBE as number) - v }),
      text: (v) => `${formatNumber(sign * v, getLocale())} V`,
    }
  }
  const sp: ParamSpec = spec(sim, key)
  return {
    key,
    label: m.quantityNames[sp.quantity] ?? key,
    fromPos: (p, c, mat) => sp.fromPos(p, c, mat),
    toPos: (v, c, mat) => sp.toPos(v, c, mat),
    get: (p) => p[key] as number,
    // U_BE neben U_BC: U_BC bleibt, U_CE folgt. Sonst ändert die Karte nur ihre zwei Parameter (U_CE
    // gehört dann zum Schlüssel der Karte und darf sich nicht verschieben)
    set: (p, v) => (sim === 'bipolar' && key === 'UBE' && other === 'UBC' ? { ...p, UBE: v, UCE: v - ((p.UBE as number) - (p.UCE as number)) } : { ...p, [key]: v }),
    text: (v) => paramText(sp, v, sp.kind === 'voltage' ? sign : 1),
  }
}

/** Neutrale Normalfälle (grau) und Durchbrüche (orange) */
const NEUTRAL = new Set(['exhaustion', 'equilibrium', 'ideal', 'active', 'saturation', 'ohm'])
const BREAKDOWN = new Set(['zener', 'zenerAvalanche', 'avalanche', 'thermal', 'punch', 'subDiode'])

/**
 * Landkarte der Effekte: jeder Fall ist ein Gebiet über zwei Parametern. Der rote Punkt ist der
 * aktuelle Zustand und lässt sich ziehen; die Karte verändert nur die zwei Parameter ihrer Achsen.
 * Die Grenzen werden aus den übrigen Parametern berechnet (dieselbe Erkennung wie die Plakette).
 */
export function MapPanel({ ui, params, setParams, constants, detected }: { ui: SimUI<unknown>; params: Params; setParams: (p: Params, o?: { commit?: boolean }) => void; constants: Constants; detected: Detected }) {
  const sim = ui.sim
  const [axes, setAxes] = useState<[string, string]>(ui.mapDefault)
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
  useEffect(() => {
    let alive = true
    const cells: string[] = new Array(NX * NY).fill('')
    // Grob zuerst, dann feiner: jede achte Zelle, dann jede vierte … So ist die Karte schon nach
    // kurzer Zeit überall gefüllt, auch wenn die Werkbank daneben die meiste Rechenzeit braucht.
    const order = mapOrder(NX, NY)
    const known = new Uint8Array(NX * NY)
    let i = 0
    const base = JSON.parse(rest) as Params
    const work = () => {
      if (!alive) return
      const t0 = performance.now()
      while (i < order.length && performance.now() - t0 < 12) {
        const k = order[i]
        const ix = k % NX
        const iy = Math.floor(k / NX)
        let p: Params = { ...params, ...base }
        p = ax.set(p, ax.fromPos((ix + 0.5) / NX, constants, mat))
        p = ay.set(p, ay.fromPos((iy + 0.5) / NY, constants, mat))
        try {
          cells[k] = ui.detect(ui.evaluate(p, constants, { quick: true }), constants).case
        } catch {
          cells[k] = ''
        }
        known[k] = 1
        i++
      }
      setGrid({ key: gridKey, cells: fillFromCoarse(cells, known, NX) })
      if (i < order.length) timer = window.setTimeout(work, 0)
    }
    let timer = window.setTimeout(work, 30)
    return () => {
      alive = false
      window.clearTimeout(timer)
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
    const color = (k: string) => (NEUTRAL.has(k) ? alpha(pal.ring, 0.22) : BREAKDOWN.has(k) ? alpha(pal.ho, 0.3) : others[keys.filter((x) => !NEUTRAL.has(x) && !BREAKDOWN.has(x)).indexOf(k) % 3])
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i]
      if (!k) continue
      const ix = i % NX
      const iy = Math.floor(i / NX)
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
    // Beschriftung im Schwerpunkt jedes Gebiets; schmale senkrecht
    ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const k of keys) {
      let sx = 0
      let sy = 0
      let n = 0
      let minX = NX
      let maxX = 0
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] !== k) continue
        const ix = i % NX
        sx += ix
        sy += Math.floor(i / NX)
        n++
        minX = Math.min(minX, ix)
        maxX = Math.max(maxX, ix)
      }
      if (n < 6) continue
      const x = ((sx / n + 0.5) / NX) * size.W
      const y = size.H - ((sy / n + 0.5) / NY) * size.H
      const label = m.effects[`${sim}.${k}`]?.title ?? k
      const narrow = (maxX - minX + 1) * cw < ctx.measureText(label).width + 8
      ctx.save()
      ctx.translate(x, y)
      if (narrow) ctx.rotate(-Math.PI / 2)
      ctx.lineWidth = 3
      ctx.strokeStyle = pal.bg
      ctx.strokeText(label, 0, 0)
      ctx.fillStyle = pal.fg
      ctx.fillText(label, 0, 0)
      ctx.restore()
    }
  }, [cells, keys, size, sim, theme])

  const px = ax.toPos(ax.get(params), constants, mat)
  const py = ay.toPos(ay.get(params), constants, mat)
  const dragging = useRef(false)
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
  const key = (e: KeyboardEvent) => {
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
  const here = m.effects[`${sim}.${detected.case}`]
  const eff = effectOf(sim, detected.case)
  const axisMenu = (which: 0 | 1) => (
    <Popup
      kind="menu"
      title={which === 0 ? m.axisX : m.axisY}
      checks
      trigger={
        <button type="button" className="flex h-9 min-w-0 items-center gap-1 rounded-md border px-2 text-left text-sm hover:bg-accent">
          <span className="truncate"><Sub text={(which === 0 ? ax : ay).label} /></span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      }
    >
      {ui.mapAxes.filter((a) => a !== axes[1 - which]).map((a) => (
        <PopupItem key={a} checked={axes[which] === a} onSelect={() => setAxes(which === 0 ? [a, axes[1]] : [axes[0], a])}>
          <Sub text={axisDef(sim, a, sign).label} />
        </PopupItem>
      ))}
    </Popup>
  )
  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          {m.axisX}
          {axisMenu(0)}
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          {m.axisY}
          {axisMenu(1)}
        </label>
      </div>
      <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-1 gap-y-1">
      {/* y-Achse: Titel senkrecht, unten der kleinste, oben der größte Wert */}
      <div className="relative" aria-hidden>
        <div
          className="absolute top-0 left-0 flex origin-top-left items-center justify-between gap-2 font-mono text-[11px] leading-4 text-muted-foreground"
          style={{ width: size.H, transform: `translateY(${size.H}px) rotate(-90deg)` }}
        >
          <span>{ay.text(ay.fromPos(0, constants, mat))}</span>
          <span className="truncate font-sans"><Sub text={ay.label} /> →</span>
          <span>{ay.text(ay.fromPos(1, constants, mat))}</span>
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
            dragging.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            setFrom(e)
          }}
          onPointerMove={(e) => dragging.current && setFrom(e)}
          onPointerUp={() => {
            if (!dragging.current) return
            dragging.current = false
            setParams({}, { commit: true })
          }}
          // abgebrochen (System-Geste, verlorene Erfassung): nicht weiter ziehen, sonst zog später
          // schon das Überfahren mit der Maus den Punkt
          onPointerCancel={() => (dragging.current = false)}
          onLostPointerCapture={() => (dragging.current = false)}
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
        <span>{ax.text(ax.fromPos(0, constants, mat))}</span>
        <span className="truncate font-sans"><Sub text={ax.label} /> →</span>
        <span>{ax.text(ax.fromPos(1, constants, mat))}</span>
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
