import { useEffect, useId, useRef, useState } from 'react'

import { Sub } from '@/components/sub'
import { formatTrim as formatNumber, plainSub, splitSub } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ChartSpec, Series } from '@/sims/types'

const COLORS: Record<Series['color'], string> = {
  fg: 'var(--foreground)',
  el: 'var(--kind-ue-border)',
  ho: 'var(--kind-pr-border)',
  fermi: 'var(--kind-s-border)',
  field: 'var(--kind-tu-border)',
  lime: 'var(--kind-wf-border)',
  ring: 'var(--ring)',
  red: 'var(--accent-red)',
}

function SvgSub({ text }: { text: string }) {
  return (
    <>
      {splitSub(text).map((p, i) =>
        p.sub ? (
          <tspan key={i} baselineShift="sub" fontSize="0.8em">
            {p.t}
          </tspan>
        ) : (
          <tspan key={i}>{p.t}</tspan>
        ),
      )}
    </>
  )
}

function niceTicks(lo: number, hi: number, n = 4): number[] {
  const span = hi - lo
  if (!(span > 0) || !Number.isFinite(span)) return Number.isFinite(lo) ? [lo] : []
  const raw = span / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * step; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v)
  return out
}

function sup(n: number): string {
  const map: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }
  return String(n).split('').map((c) => map[c] ?? c).join('')
}

/**
 * Diagramm der Messung als SVG: Achsen mit Werten, Kurven, der Arbeitspunkt als roter Punkt mit
 * gestrichelter Linie zur Achse, Schatten in ihrer Farbe (gestrichelt, was auch sonst gestrichelt ist). Die Beschreibung mit den aktuellen Werten steht für
 * Screenreader daneben.
 */
/** Ein Schatten im Diagramm: seine Kurven in seiner Farbe (CSS) */
export type ChartShadow = { spec: ChartSpec; color: string }

export function Chart({ spec, shadows = [], height = 190, className }: { spec: ChartSpec; shadows?: readonly ChartShadow[]; height?: number; className?: string }) {
  const clipId = 'clip' + useId().replace(/:/g, '')
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(260)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  let padL = 44
  const padR = 8
  // Oben steht der Titel der y-Achse, unten unter den Zahlen der der x-Achse
  const padT = 22
  const padB = 38
  const H = height
  const xs = spec.series.flatMap((s) => s.x)
  const ys = spec.series.flatMap((s) => s.y).filter((v) => Number.isFinite(v))
  const xLog = !!spec.x.log
  const yLog = !!spec.y.log
  const tx = (v: number) => (xLog ? Math.log10(Math.max(v, 1e-300)) : v)
  const ty = (v: number) => (yLog ? Math.log10(Math.max(Math.abs(v), 1e-300)) : v)
  let x0 = spec.x.min ?? (xs.length ? Math.min(...xs) : 0)
  let x1 = spec.x.max ?? (xs.length ? Math.max(...xs) : 1)
  let y0 = spec.y.min ?? (ys.length ? Math.min(...ys) : 0)
  let y1 = spec.y.max ?? (ys.length ? Math.max(...ys) : 1)
  if (spec.point) {
    y0 = Math.min(y0, spec.point.y)
    y1 = Math.max(y1, spec.point.y)
  }
  if (spec.bars) {
    x0 = 0
    x1 = spec.bars.length
    y0 = spec.y.min ?? 0
    y1 = spec.y.max ?? Math.max(...spec.bars.map((b) => b.v)) * 1.1
  }
  let X0 = tx(x0)
  let X1 = tx(x1)
  let Y0 = ty(y0)
  let Y1 = ty(y1)
  if (yLog) {
    Y0 = Math.floor(Math.max(Y0, Y1 - 16))
    Y1 = Math.ceil(Y1)
  } else if (spec.y.min === undefined || spec.y.max === undefined) {
    const pad = (Y1 - Y0) * 0.06 || 1
    if (spec.y.min === undefined) Y0 -= Y0 === 0 ? 0 : pad
    if (spec.y.max === undefined) Y1 += pad
    if (Y0 > 0 && !yLog && spec.y.min === undefined) Y0 = Math.min(0, Y0)
  }
  // Alles auf einem Wert: eine Spanne in dessen Größenordnung. Gemessen wird relativ, denn auch Ströme
  // um 10⁻²⁰ A haben eine Kurve; logarithmisch ist es eine Dekade.
  const flat = (a: number, b: number) => !(b - a > 1e-9 * Math.max(Math.abs(a), Math.abs(b)))
  if (flat(X0, X1)) X1 = X0 + (xLog ? 1 : Math.abs(X0) || 1)
  if (flat(Y0, Y1)) Y1 = Y0 + (yLog ? 1 : Math.abs(Y0) || 1)
  const px = (v: number) => padL + ((tx(v) - X0) / (X1 - X0)) * (W - padL - padR)
  const py = (v: number) => padT + (1 - (ty(v) - Y0) / (Y1 - Y0)) * (H - padT - padB)
  const path = (s: Series) => {
    let d = ''
    let pen = false
    for (let i = 0; i < s.x.length; i++) {
      const vx = s.x[i]
      const vy = s.y[i]
      if (!Number.isFinite(vy) || (yLog && vy <= 0)) {
        pen = false
        continue
      }
      const X = px(vx)
      // Weit außerhalb begrenzt (SVG verträgt keine beliebigen Zahlen), nie am Rand: dort liefe die Kurve
      // als waagrechte Linie weiter. Was übersteht, schneidet clipPath ab
      const Y = Math.min(9 * H, Math.max(-9 * H, py(vy)))
      d += `${pen ? 'L' : 'M'}${X.toFixed(1)} ${Y.toFixed(1)}`
      pen = true
    }
    return d
  }
  const xTicks = spec.x.ticks ?? (xLog ? decadeTicks(X0, X1) : niceTicks(X0, X1).map((v) => ({ v, text: formatNumber(v) })))
  const yTicks = yLog ? decadeTicks(Y0, Y1) : niceTicks(Y0, Y1).map((v) => ({ v, text: formatNumber(v) }))
  // „−2·10⁻²⁰“ ist breiter als der Rand: 6,6 px je Zeichen (mono, 11 px) und 4 px Abstand
  if (!yLog) padL = Math.max(padL, ...yTicks.map((t) => 6.6 * t.text.length + 4))
  const zeroY = !yLog && Y0 < 0 && Y1 > 0 ? py(0) : null
  const zeroX = !xLog && X0 < 0 && X1 > 0 && !spec.bars ? px(0) : null
  // Hilfslinien nur in der Fläche: links davon stehen die Zahlen der y-Achse. Was außerhalb liegt (f_T
  // eines langsamen Transistors), steht als Text unter dem Diagramm
  const allGuides = (spec.guides ?? []).filter((g) => Number.isFinite(g.x ?? g.y))
  const within = (g: { x?: number }) => g.x === undefined || (tx(g.x) >= X0 && tx(g.x) <= X1)
  const guides = allGuides.filter(within)
  const outside = allGuides.filter((g) => !within(g))
  // Legende nur für Kurven, die man sieht (nicht ganz hinter den Grenzen, nicht ganz neben der Achse)
  const legend = spec.series.filter((s) => {
    const v = s.y.filter((y) => Number.isFinite(y) && !(yLog && y <= 0)).map(ty)
    return s.label && v.length > 1 && Math.min(...v) <= Y1 && Math.max(...v) >= Y0
  })
  return (
    <div ref={box} className={cn('relative w-full', className)}>
      <svg width={W} height={H} role="img" aria-label={plainSub(spec.description)} className="block overflow-visible">
        {/* Gitter und Achsen */}
        {yTicks.map((t, i) => (
          <g key={`y${i}`}>
            <line x1={padL} x2={W - padR} y1={py(yLog ? 10 ** t.v : t.v)} y2={py(yLog ? 10 ** t.v : t.v)} stroke="var(--grid)" />
            <text x={padL - 4} y={py(yLog ? 10 ** t.v : t.v) + 4} textAnchor="end" className="fill-[var(--hour)] font-mono text-[11px]">
              {t.text}
            </text>
          </g>
        ))}
        {!spec.bars &&
          xTicks.map((t, i) => {
            const X = xLog ? px(10 ** t.v) : px(t.v)
            return (
              <g key={`x${i}`}>
                <line x1={X} x2={X} y1={padT} y2={H - padB} stroke="var(--grid)" />
                <text x={X} y={H - padB + 14} textAnchor="middle" className="fill-[var(--hour)] font-mono text-[11px]">
                  {t.text}
                </text>
              </g>
            )
          })}
        {zeroY !== null && <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke="var(--ring)" />}
        {zeroX !== null && <line x1={zeroX} x2={zeroX} y1={padT} y2={H - padB} stroke="var(--ring)" />}
        <text x={W - padR} y={H - 4} textAnchor="end" className="fill-[var(--muted-foreground)] text-[11px]">
          <SvgSub text={spec.x.label} />
        </text>
        <text x={0} y={11} className="fill-[var(--muted-foreground)] text-[11px]">
          <SvgSub text={spec.y.label} />
        </text>
        {/* Balken */}
        {spec.bars?.map((b, i) => {
          const bw = (W - padL - padR) / spec.bars!.length
          const X = padL + i * bw + bw * 0.2
          const Y = py(b.v)
          return (
            <g key={b.label}>
              <rect x={X} y={Y} width={bw * 0.6} height={H - padB - Y} rx={3} fill={b.highlight ? 'var(--accent-red)' : COLORS[b.color]} opacity={b.highlight ? 1 : 0.55} />
              <text x={X + bw * 0.3} y={H - padB + 14} textAnchor="middle" className="fill-[var(--foreground)] text-[11px]">
                {b.label}
              </text>
            </g>
          )
        })}
        {/* Hilfslinien */}
        {guides.map((g, i) => {
          const [x1, x2] = g.x === undefined ? [padL, W - padR] : [px(g.x), px(g.x)]
          const [y1, y2] = g.y === undefined ? [padT, H - padB] : [py(g.y), py(g.y)]
          return <line key={i} x1={x1} x2={x2} y1={y1} y2={y2} stroke="var(--kind-s-border)" strokeDasharray="4 3" />
        })}
        {/* Kurven nur in der Fläche des Diagramms */}
        <clipPath id={clipId}>
          {/* 1,5 px mehr: eine Linie auf dem Rand behält ihre ganze Breite, die Zahlen der Achse bleiben frei */}
          <rect x={padL - 1.5} y={padT - 1.5} width={Math.max(0, W - padL - padR + 3)} height={Math.max(0, H - padT - padB + 3)} />
        </clipPath>
        {/* Schatten */}
        <g clipPath={`url(#${clipId})`}>
          {shadows.map((sh, k) => (
            <g key={`s${k}`}>
              {sh.spec.series.map((s, i) => (
                <path key={i} d={path(s)} fill="none" stroke={sh.color} strokeWidth={1.5} strokeDasharray={s.dashed ? '4 3' : undefined} opacity={s.color === 'ring' ? 0.5 : 1} />
              ))}
            </g>
          ))}
        </g>
        {/* Arbeitspunkte der Schatten: ganz oder, außerhalb der Achsen, gar nicht */}
        {shadows.map(({ spec: { point }, color }, k) => {
          if (!point || (yLog && point.y <= 0)) return null
          const [cx, cy] = [px(point.x), py(point.y)]
          return cx > padL - 1 && cx < W - padR + 1 && cy > padT - 1 && cy < H - padB + 1 && <circle key={k} cx={cx} cy={cy} r={4.5} fill={color} />
        })}
        <g clipPath={`url(#${clipId})`}>
          {spec.series.map((s, i) => (
            <path key={i} d={path(s)} fill="none" stroke={COLORS[s.color]} strokeWidth={s.width ?? 1.5} strokeDasharray={s.dashed ? '4 3' : undefined} strokeLinejoin="round" />
          ))}
        </g>
        {/* Text der Hilfslinien über den Kurven, mit einem Rand in der Farbe der Karte */}
        {guides.map((g, i) => {
          const w = 6.6 * plainSub(g.text).length
          const X = g.x === undefined ? padL : px(g.x)
          // links der Linie, wo er dort hinpasst (unten) oder rechts wenig Platz ist (oben)
          const end = g.x !== undefined && (g.bottom ? X - padL > w + 8 : X > W * 0.6)
          // unten rechts der Linie, solange er nicht bis unter das Ende der fallenden Kurve reicht, sonst ganz
          // links, über die Linie hinweg
          const start = !g.bottom ? Math.min(X + 4, W - w) : X + 4 + w <= padL + 0.88 * (W - padL - padR) ? X + 4 : padL + 4
          return (
            <text
              key={i}
              x={end ? X - 4 : start}
              // waagrechte Linie: links über ihr, wo die niedrigen Balken stehen; sonst je Text eine Zeile
              y={g.y !== undefined ? py(g.y) - 4 : g.bottom ? H - padB - 10 - (guides.length - 1 - i) * 16 : padT + 10 + i * 16}
              textAnchor={end ? 'end' : 'start'}
              paintOrder="stroke"
              strokeWidth={4}
              strokeLinejoin="round"
              className={cn('fill-[var(--muted-foreground)] stroke-[var(--card)] text-[11px] forced-colors:stroke-[Canvas]', g.x !== undefined && 'font-mono')}
            >
              <SvgSub text={g.text} />
            </text>
          )
        })}
        {spec.point && Number.isFinite(spec.point.x) && Number.isFinite(spec.point.y) && (() => {
          // logarithmisch liegt 0 (j = 0 im Gleichgewicht) oder ein Wert unter der Achse am unteren Rand:
          // der Arbeitspunkt bleibt sichtbar
          const below = yLog && (spec.point.y <= 0 || ty(spec.point.y) < Y0)
          const cy = below ? H - padB : py(spec.point.y)
          return (
            <g>
              <line x1={px(spec.point.x)} x2={px(spec.point.x)} y1={cy} y2={zeroY ?? H - padB} stroke="var(--accent-red)" strokeDasharray="2 3" />
              <circle cx={px(spec.point.x)} cy={cy} r={5.5} fill="var(--accent-red)" stroke="var(--card)" strokeWidth={2} />
            </g>
          )
        })()}
      </svg>
      {outside.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          <Sub text={outside.map((g) => g.text).join(', ')} />
        </p>
      )}
      {legend.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {legend.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1">
              {/* die Farbe sagt, welche Kurve: sie bleibt auch bei erzwungenen Farben */}
              <span aria-hidden className="inline-block h-0.5 w-3 rounded-full forced-color-adjust-none" style={{ background: COLORS[s.color] }} />
              <Sub text={s.label ?? ''} />
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function decadeTicks(lo: number, hi: number): { v: number; text: string }[] {
  const span = hi - lo
  const step = span > 12 ? 4 : span > 6 ? 2 : 1
  const out: { v: number; text: string }[] = []
  for (let d = Math.ceil(lo / step) * step; d <= hi; d += step) out.push({ v: d, text: `10${sup(d)}` })
  return out
}
