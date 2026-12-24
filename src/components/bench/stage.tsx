import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { readPalette, type Palette } from '@/lib/draw/common'
import { cn } from '@/lib/utils'

export function useCanvas(draw: (ctx: CanvasRenderingContext2D, W: number, H: number, pal: Palette) => void) {
  // State, not refs: the box comes a render after its place on the bench (`usePieces`), and the observer
  // must wait for it.
  const [boxEl, setBoxEl] = useState<HTMLDivElement | null>(null)
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const canvasRef = useCallback((el: HTMLCanvasElement | null) => {
    canvas.current = el
    setCanvasEl(el)
  }, [])
  const size = useRef({ W: 0, H: 0, dpr: 1 })
  const pal = useRef<Palette | null>(null)
  const drawRef = useRef(draw)
  useLayoutEffect(() => {
    drawRef.current = draw
  })
  const paint = useRef(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx || size.current.W === 0) return
    const palette = pal.current ?? readPalette()
    pal.current = palette
    const { W, H, dpr } = size.current
    // In device pixels: rounded, the canvas can be half a pixel larger than W·dpr.
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawRef.current(ctx, W, H, palette)
  })
  useLayoutEffect(() => {
    const b = boxEl
    // The element of canvasEl, through the ref: state must not be mutated.
    const cv = canvas.current
    if (!b || !cv || !canvasEl) return
    size.current = { W: 0, H: 0, dpr: 1 }
    const resize = () => {
      const W = b.clientWidth
      const H = b.clientHeight
      const dpr = window.devicePixelRatio || 1
      if (W === size.current.W && H === size.current.H && dpr === size.current.dpr) return
      size.current = { W, H, dpr }
      cv.width = Math.round(W * dpr)
      cv.height = Math.round(H * dpr)
      paint.current()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(b)
    resize()
    // On a screen with another pixel density the size stays the same, so the ResizeObserver is silent.
    let mq: MediaQueryList | null = null
    const onDpr = () => {
      resize()
      watch()
    }
    const watch = () => {
      mq?.removeEventListener('change', onDpr)
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      mq.addEventListener('change', onDpr)
    }
    watch()
    return () => {
      ro.disconnect()
      mq?.removeEventListener('change', onDpr)
    }
  }, [boxEl, canvasEl])
  useEffect(() => {
    let alive = true
    const reset = () => {
      if (!alive) return
      pal.current = null
      paint.current()
    }
    const mo = new MutationObserver(reset)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    void document.fonts.ready.then(reset)
    return () => {
      alive = false
      mo.disconnect()
    }
  }, [])
  return useMemo(() => ({ box: setBoxEl, canvas: canvasRef, paint: () => paint.current(), size }), [canvasRef])
}

export function CanvasBox({
  c: { box, canvas },
  label,
  className,
  children,
}: {
  c: ReturnType<typeof useCanvas>
  label: string
  className?: string
  children?: ReactNode
}) {
  return (
    <div ref={box} className={cn('relative min-h-0 w-full', className)}>
      <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 block size-full select-none" />
      {children}
    </div>
  )
}
