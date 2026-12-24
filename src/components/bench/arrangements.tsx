import type { ReactNode, Ref } from 'react'

import type { Pieces } from '@/components/bench/pieces'
import { ViewControls } from '@/components/ohmtools/views'
import { m } from '@/i18n'
import { GUTTER, type BenchLayout } from '@/lib/layout'
import { cn } from '@/lib/utils'

// `data-setup` marks where the setup of the device stands: a control of it that a turn takes away leaves the focus there.
type Arrangement = {
  here: Pieces<ReactNode>
  /** The row that holds the time controls, to measure what fits into it */
  timeRow: Ref<HTMLDivElement>
  /** With a large font the rest of that row gives way */
  tight: boolean
  timeInHeader: boolean
  guide: boolean
  badges: number
  sources: number
  /** The MOSFET's gate stands among the sources */
  gate: boolean
  headCols: string
  wires: ReactNode
}

export function Arranged({ layout, ...rest }: Arrangement & { layout: BenchLayout }) {
  switch (layout) {
    case 'wide':
      return <Wide {...rest} />
    case 'compact':
      return <Compact {...rest} />
    case 'sideways':
      return <Sideways {...rest} />
    case 'upright':
      return <Upright {...rest} />
  }
}

// `data-row`: what the wires connect.
function Wide({ here, timeInHeader, badges, sources, headCols, wires }: Arrangement) {
  const manyBadges = badges > 2
  // A wide window, until App has set the slot in the header.
  const timeHere = !timeInHeader
  return (
    <div className={cn('flex min-h-0 flex-1 gap-2 overflow-hidden pt-4 pb-3', GUTTER)}>
      <aside data-setup aria-label={m.environment} className="flex w-[max(84px,5.125rem)] shrink-0 flex-col items-center gap-2 [container-type:size]">
        {here.temperature}
        <div className="mt-4 flex w-full flex-col gap-2">{here.tiles}</div>
        <div className="mt-auto pt-2">{here.links}</div>
      </aside>
      <section aria-label={m.simsLabel} className="relative mx-auto flex w-full max-w-[1500px] min-w-0 flex-1 flex-col gap-2 [container-type:size]">
        {wires}
        <div data-setup className={cn('grid h-18 shrink-0 items-start gap-4 px-4', headCols)}>
          {here.head}
        </div>
        <div data-row="device" className="relative min-h-[96px] flex-[200] px-4">{here.device}</div>
        <div data-row="dimensions" className={cn('h-9 shrink-0 px-4', YIELDS.wide.dims)}>{here.dimensions}</div>
        <div className={cn('shrink-0 px-4', YIELDS.wide.lens)}>{here.lensRow}</div>
        <div className={cn('min-h-[112px] flex-[250] px-4', YIELDS.wide.lens)}>{here.lens}</div>
        <div className={cn('shrink-0 px-4', YIELDS.wide.badges)}>
          <div className={cn('relative', !timeHere ? 'h-6' : manyBadges ? 'h-[68px]' : 'h-9')}>
            {here.badges}
            {timeHere && <div className={cn('absolute left-1/2 -translate-x-1/2', manyBadges ? 'top-8' : 'top-0')}>{here.time}</div>}
          </div>
        </div>
        <div data-row="sources" className={cn('flex shrink-0 gap-4 px-4', sources > 1 ? 'justify-between' : 'justify-center')}>{here.sources}</div>
      </section>
    </div>
  )
}

const BENCH = 'flex min-h-0 flex-1 flex-col gap-2 overflow-hidden pt-3 pb-2 [container-type:size]'
const GUIDE_CARD = 'flex shrink flex-col rounded-lg border bg-card p-3 short:min-h-0 short:px-3 short:py-1.5'

function Compact({ here, timeRow, tight, guide, sources, headCols }: Arrangement) {
  const yields = guide ? YIELDS.compactGuide : YIELDS.compact
  return (
    <div className={cn(BENCH, GUTTER)}>
      <div ref={timeRow} className={cn('flex shrink-0 items-center gap-x-4 gap-y-2', tight && 'flex-wrap')}>
        {/* Below its 11.5rem only when even the shortest time controls would not fit otherwise. */}
        <div data-setup className={cn('max-w-52 min-w-34 grow', tight ? 'basis-34' : 'basis-[11.5rem]')}>
          {here.temperature}
        </div>
        <div data-setup className="flex shrink-0 items-center gap-2">
          {here.tiles}
          {here.links}
        </div>
        <div className={cn('ml-auto', tight && 'flex basis-full justify-end')}>{here.time}</div>
      </div>
      <div data-setup className={cn('grid shrink-0 items-start gap-4', headCols)}>
        {here.head}
      </div>
      {guide && <div className={cn(GUIDE_CARD, 'min-h-18', yields.guide)}>{here.guide}</div>}
      <div className={cn('relative min-h-[min(4.5rem,72px)] flex-[200]', yields.device)}>{here.device}</div>
      <div className={cn('h-8 shrink-0', yields.dims)}>{here.dimensions}</div>
      <div className={cn('shrink-0', yields.lens)}>{here.lensRow}</div>
      <div className={cn('min-h-[min(4.5rem,72px)] flex-[250]', yields.lens)}>{here.lens}</div>
      <div className={cn('shrink-0', yields.badges)}>
        <div className="relative h-6">{here.badges}</div>
      </div>
      <div className={cn('flex shrink-0 gap-4', sources > 1 ? 'justify-between' : 'justify-center')}>{here.sources}</div>
    </div>
  )
}

function Sideways({ here, timeRow, timeInHeader, guide, sources }: Arrangement) {
  const timeHere = !timeInHeader
  return (
    <div className={cn(BENCH, GUTTER)}>
      {guide && <div className={cn(GUIDE_CARD, 'min-h-18')}>{here.guide}</div>}
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div ref={timeHere ? timeRow : undefined} className={cn('flex shrink-0 items-center justify-between gap-1', timeHere && 'h-9')}>
            <Setup>{here.setup}</Setup>
            {timeHere && here.time}
          </div>
          <div className="relative min-h-0 flex-1">{here.device}</div>
          <div className={cn('h-8 shrink-0', guide ? '[@container(height<21rem)]:hidden' : '[@container(height<14rem)]:hidden')}>{here.dimensions}</div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {/* As high as the row beside it, so that device and lens begin at the same height. */}
          <div className={cn('flex shrink-0 items-center', timeHere && 'h-9')}>{here.lensRow}</div>
          <div className="min-h-0 flex-1">{here.lens}</div>
        </div>
      </div>
      <div className={cn('shrink-0', guide ? '[@container(height<19rem)]:hidden' : '[@container(height<10.5rem)]:hidden')}>
        <div className="relative h-6">{here.badges}</div>
      </div>
      <div className={cn('flex shrink-0 gap-4', sources > 1 ? 'justify-between' : 'justify-center', guide && '[@container(height<15rem)]:hidden')}>{here.sources}</div>
    </div>
  )
}

// The height of the bench decides what yields, not that of the window: the bar at the bottom is higher for the
// MOSFET. First the dimensions, then with the guide's card the lens (landscape: the badges).
function Upright({ here, timeRow, guide, badges, sources, gate }: Arrangement) {
  const lensYields = guide ? '[@container(height<21.25rem)]:hidden' : '[@container(height<9rem)]:hidden'
  return (
    <div className={cn(BENCH, GUTTER)}>
      <div ref={timeRow} className="flex shrink-0 items-center justify-between gap-1">
        <Setup>{here.setup}</Setup>
        {here.time}
      </div>
      {/* Never below three lines of text: there the lens yields first. */}
      {guide && <div className={cn(GUIDE_CARD, 'min-h-30 [@container(height<13.75rem)]:min-h-[min(6rem,96px)] [@container(height<13.75rem)]:p-2')}>{here.guide}</div>}
      {/* The pictures hold no more with a larger font: their heights do not grow with it. */}
      <div
        className={cn(
          'relative min-h-[min(3.25rem,52px)] shrink grow-0 basis-[min(10rem,160px)] [@media(height<700px)]:basis-[min(8rem,128px)]',
          guide
            ? '[@container(height<9rem)]:hidden [@container(height<13.75rem)]:min-h-[min(2.5rem,40px)]'
            : cn('[@container(height<15.75rem)]:basis-14!', gate && '[@container(15.75rem<=height<23rem)]:basis-24!'),
        )}
      >
        {here.device}
      </div>
      <div className={cn('h-8 shrink-0', guide ? '[@container(height<28.75rem)]:hidden' : '[@container(height<18rem)]:hidden')}>{here.dimensions}</div>
      <div className={cn('shrink-0', lensYields)}>{here.lensRow}</div>
      <div
        className={cn(
          'min-h-[min(5rem,80px)] flex-[250]',
          guide ? '[@container(height<23.75rem)]:min-h-[min(4rem,64px)]' : '[@container(height<13.75rem)]:min-h-[min(2.5rem,40px)]',
          lensYields,
        )}
      >
        {here.lens}
      </div>
      {/* Not as `narrow`: that goes a moment before the bench turns, and what is in it with it. */}
      <ViewControls>
        <div className="-order-1 flex flex-col gap-2">
          <div className={cn('flex flex-wrap items-center gap-1 [&_*]:text-[11px]', badges === 1 ? 'justify-end' : 'justify-between')}>{here.badges}</div>
          <div className={cn('grid gap-2', sources > 1 && 'grid-cols-2')}>{here.sources}</div>
        </div>
      </ViewControls>
    </div>
  )
}

const Setup = ({ children }: { children: ReactNode }) => (
  <div data-setup className="contents">
    {children}
  </div>
)

// The rows with text grow with the font, the pictures do not: the height all of it needs is a sum of rem and px, and with a
// 16px font a window always has it (but the lowest ones with the guide's card).
const YIELDS = {
  wide: {
    dims: '[@container(height<calc(18rem+208px))]:hidden',
    badges: '[@container(height<calc(15.25rem+208px))]:hidden',
    lens: '[@container(height<calc(13.25rem+208px))]:hidden',
  },
  compact: {
    dims: '[@container(height<calc(22rem+144px))]:hidden',
    badges: '[@container(height<calc(19.5rem+144px))]:hidden',
    lens: '[@container(height<calc(17.5rem+144px))]:hidden',
    device: undefined,
    guide: undefined,
  },
  compactGuide: {
    dims: '[@container(height<calc(27rem+144px))]:hidden',
    badges: '[@container(height<calc(24.5rem+144px))]:hidden',
    lens: '[@container(height<calc(22.5rem+144px))]:hidden',
    device: '[@container(height<calc(19.25rem+72px))]:min-h-[56px]',
    guide: '[@container(height<calc(19.25rem+72px))]:min-h-[72px] [@container(height<calc(19.25rem+72px))]:p-2',
  },
}
