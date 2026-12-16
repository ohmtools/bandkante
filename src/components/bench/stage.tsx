import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { readPalette, type Palette } from '@/lib/draw/common'
import { cn } from '@/lib/utils'

/**
 * Ein Canvas, das seine Größe vom Layout nimmt und bei jeder Änderung (Größe, Farbschema, Schriften)
 * neu zeichnet. `draw` bekommt den Kontext in CSS-Pixeln.
 */
export function useCanvas(draw: (ctx: CanvasRenderingContext2D, W: number, H: number, pal: Palette) => void) {
  // Box und Canvas als Zustand: wechselt das Layout (breit, hochkant, Telefon quer), steht der Kasten an
  // anderer Stelle im Baum und ist ein neues Element; das Messen hing sonst am alten, abgelösten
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
    pal.current ??= readPalette()
    const { W, H, dpr } = size.current
    // die ganze Fläche in Gerätepixeln: gerundet kann sie einen halben Pixel größer sein als W·dpr
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawRef.current(ctx, W, H, pal.current)
  })
  useLayoutEffect(() => {
    const b = boxEl
    // dasselbe Element wie canvasEl, über die Ref (Zustand wird nicht verändert)
    const cv = canvas.current
    if (!b || !cv || !canvasEl) return
    // ein neues Canvas hat noch keine Größe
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
    // Auf einen Bildschirm mit anderer Pixeldichte gezogen: gleiche Größe, neue Auflösung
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
  c,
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
    <div ref={c.box} className={cn('relative min-h-0 w-full', className)}>
      <canvas ref={c.canvas} role="img" aria-label={label} className="absolute inset-0 block size-full select-none" />
      {children}
    </div>
  )
}
