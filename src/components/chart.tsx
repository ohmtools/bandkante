import { useEffect, useId, useRef, useState } from 'react'

import { Sub } from '@/components/sub'
import { chartLayout, onAxisOf, type ChartShadow, type ChartSpec, type Series } from '@/lib/chart'
import { plainSub, splitSub } from '@/lib/format'
import { cn } from '@/lib/utils'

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

export function Chart({ spec, shadows: ownShadows = [], height: H = 190, className }: { spec: ChartSpec; shadows?: readonly ChartShadow[]; height?: number; className?: string }) {
  const shadows = ownShadows.map((sh) => onAxisOf(spec, sh))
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
  const { left, right, top, bottom, xTicks, yTicks, zeroX, zeroY, path, bars, guides, outside, point, shadowPoint, legend } = chartLayout(spec, W, H)
  return (
    <div ref={box} className={cn('relative w-full', className)}>
      <svg width={W} height={H} role="img" aria-label={plainSub(spec.description)} className="block overflow-visible">
        {yTicks.map((t, i) => (
          <g key={`y${i}`}>
            <line x1={left} x2={right} y1={t.at} y2={t.at} stroke="var(--grid)" />
            <text x={left - 4} y={t.at + 4} textAnchor="end" className="fill-[var(--hour)] font-mono text-[11px]">
              {t.text}
            </text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <g key={`x${i}`}>
            <line x1={t.at} x2={t.at} y1={top} y2={bottom} stroke="var(--grid)" />
            <text x={t.at} y={bottom + 14} textAnchor="middle" className="fill-[var(--hour)] font-mono text-[11px]">
              {t.text}
            </text>
          </g>
        ))}
        {zeroY !== null && <line x1={left} x2={right} y1={zeroY} y2={zeroY} stroke="var(--ring)" />}
        {zeroX !== null && <line x1={zeroX} x2={zeroX} y1={top} y2={bottom} stroke="var(--ring)" />}
        <text x={right} y={H - 4} textAnchor="end" className="fill-[var(--muted-foreground)] text-[11px]">
          <SvgSub text={spec.x.label} />
        </text>
        <text x={0} y={11} className="fill-[var(--muted-foreground)] text-[11px]">
          <SvgSub text={spec.y.label} />
        </text>
        {bars.map((b) => (
          <g key={b.label}>
            <rect x={b.x} y={b.y} width={b.width} height={bottom - b.y} rx={3} fill={b.highlight ? 'var(--accent-red)' : COLORS[b.color]} opacity={b.highlight ? 1 : 0.55} />
            <text x={b.x + b.width / 2} y={bottom + 14} textAnchor="middle" className="fill-[var(--foreground)] text-[11px]">
              {b.label}
            </text>
          </g>
        ))}
        {guides.map((g, i) => (
          <line key={i} {...g.line} stroke="var(--kind-s-border)" strokeDasharray="4 3" />
        ))}
        <clipPath id={clipId}>
          {/* 1.5 px more, so a line on the edge keeps its full width. */}
          <rect x={left - 1.5} y={top - 1.5} width={Math.max(0, right - left + 3)} height={Math.max(0, bottom - top + 3)} />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          {shadows.map((sh, k) => (
            <g key={`s${k}`}>
              {sh.spec.series.map((s, i) => (
                <path key={i} d={path(s)} fill="none" stroke={sh.color} strokeWidth={1.5} strokeDasharray={s.dashed ? '4 3' : undefined} opacity={s.color === 'ring' ? 0.5 : 1} />
              ))}
            </g>
          ))}
        </g>
        {/* Not clipped: a point on the edge stays whole. */}
        {shadows.map(({ spec, color }, k) => {
          const at = shadowPoint(spec.point)
          return at && <circle key={k} cx={at.x} cy={at.y} r={4.5} fill={color} />
        })}
        <g clipPath={`url(#${clipId})`}>
          {spec.series.map((s, i) => (
            <path key={i} d={path(s)} fill="none" stroke={COLORS[s.color]} strokeWidth={s.width ?? 1.5} strokeDasharray={s.dashed ? '4 3' : undefined} strokeLinejoin="round" />
          ))}
        </g>
        {guides.map((g, i) => (
          <text
            key={i}
            x={g.label.x}
            y={g.label.y}
            textAnchor={g.label.end ? 'end' : 'start'}
            paintOrder="stroke"
            strokeWidth={4}
            strokeLinejoin="round"
            className={cn('fill-[var(--muted-foreground)] stroke-[var(--card)] text-[11px] forced-colors:stroke-[Canvas]', g.x !== undefined && 'font-mono')}
          >
            <SvgSub text={g.text} />
          </text>
        ))}
        {point && (
          <g>
            <line x1={point.x} x2={point.x} y1={point.y} y2={point.foot} stroke="var(--accent-red)" strokeDasharray="2 3" />
            <circle cx={point.x} cy={point.y} r={5.5} fill="var(--accent-red)" stroke="var(--card)" strokeWidth={2} />
          </g>
        )}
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
              {/* Only the color tells the curves apart, so it stays in forced-colors mode. */}
              <span aria-hidden className="inline-block h-0.5 w-3 rounded-full forced-color-adjust-none" style={{ background: COLORS[s.color] }} />
              <Sub text={s.label ?? ''} />
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
