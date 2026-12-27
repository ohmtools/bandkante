import { createResizeObserver } from "@solid-primitives/resize-observer";
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";

import {
  CURVE_DASHES,
  SHADOW_DASHES,
  written,
} from "~/components/canvas/dashes";
import { SHADOW_TOKENS } from "~/components/canvas/paper";
import { Subscripted } from "~/components/formula";
import type { Chart, Curve, Line } from "~/lib/chart";
import type { Colour as ShadowColour } from "~/lib/shadows";
import { withoutSubscripts } from "~/lib/subscripts";
import { text } from "~/state/language";

import { type Layout, layoutOf } from "./layout";
import { SvgText } from "./svg-text";

/** The same chart of a device that was frozen */
export interface ShadowChart {
  colour: ShadowColour;
  chart: Chart;
}

/** A curve on the edge of the area keeps its width. */
const ROOM = 1.5;
/** Of a limit or a reference */
const DASHES = "4 3";

/** Curves with names look different also to those who do not see their colours. */
function dashOf(curve: Curve, curves: readonly Curve[]) {
  if (curve.dashed) return DASHES;
  const named = curves.filter(({ name, dashed }) => name && !dashed);
  return written(CURVE_DASHES[named.indexOf(curve)] ?? []);
}

/** Those to compare with lie behind: where all run together one sees the curve of the state. */
const fromBackToFront = (curves: readonly Curve[]) => {
  const isBehind = ({ colour }: Curve) => colour === "ring";
  return [
    ...curves.filter(isBehind),
    ...curves.filter((curve) => !isBehind(curve)),
  ];
};

const token = (name: string) => `var(--${name})`;

function pathOf(layout: Layout, line: Line) {
  const { x, y } = layout.wayOf(line);
  let path = "";
  let isOpen = false;
  x.forEach((at, i) => {
    const isThere = Number.isFinite(at) && Number.isFinite(y[i]);
    if (isThere)
      path += `${isOpen ? "L" : "M"}${at.toFixed(1)} ${y[i].toFixed(1)}`;
    isOpen = isThere;
  });
  return path;
}

/** Draws any chart, as wide as its place */
export function ChartPicture(props: {
  name: string;
  chart: Chart;
  height?: number;
  shadows?: readonly ShadowChart[];
}) {
  const [box, setBox] = createSignal<HTMLElement>();
  const [width, setWidth] = createSignal(0);
  createResizeObserver(box, ({ width }) => setWidth(width));
  const height = () => props.height ?? 190;
  const layout = createMemo(() =>
    layoutOf(props.chart, { width: width(), height: height() }),
  );
  const description = () =>
    withoutSubscripts(
      props.chart.values
        ? text("chartDescription", {
            name: props.name,
            values: props.chart.values,
          })
        : props.name,
    );
  return (
    <div ref={setBox}>
      <svg
        role="img"
        aria-label={description()}
        // On paper nobody tells the width: it is scaled.
        viewBox={width() > 0 ? `0 0 ${width()} ${height()}` : undefined}
        class="block w-full overflow-visible text-[11px] select-none print:h-auto!"
        style={{ height: `${height()}px` }}
      >
        <Show when={width() > 0}>
          <Layers
            chart={props.chart}
            layout={layout()}
            shadows={props.shadows ?? []}
          />
        </Show>
      </svg>
      <Show when={layout().legend.length > 0}>
        <ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <For each={layout().legend} keyed={false}>
            {(curve) => (
              <li class="flex items-center gap-1.5">
                <svg
                  aria-hidden="true"
                  width="24"
                  height="2"
                  class="forced-color-adjust-none"
                >
                  <path
                    d="M0 1H24"
                    stroke={token(curve().colour)}
                    stroke-width="2"
                    stroke-dasharray={dashOf(curve(), props.chart.curves)}
                  />
                </svg>
                <Subscripted text={curve().name!} />
              </li>
            )}
          </For>
        </ul>
      </Show>
      <For each={[...layout().below, props.chart.note]} keyed={false}>
        {(line) => (
          <Show when={line()}>
            {(line) => (
              <p class="mt-1 text-xs text-muted-foreground">
                <Subscripted text={line()} />
              </p>
            )}
          </Show>
        )}
      </For>
    </div>
  );
}

/** From back to front */
function Layers(props: {
  chart: Chart;
  layout: Layout;
  shadows: readonly ShadowChart[];
}) {
  const clip = createUniqueId();
  const area = () => props.layout.area;
  return (
    <>
      <clipPath id={clip}>
        <rect
          x={area().left - ROOM}
          y={area().top - ROOM}
          width={Math.max(0, area().right - area().left) + 2 * ROOM}
          height={area().bottom - area().top + 2 * ROOM}
        />
      </clipPath>
      <Axes chart={props.chart} layout={props.layout} />
      <Bars chart={props.chart} layout={props.layout} />
      <g class="stroke-kind-s-border" stroke-dasharray={DASHES}>
        <For each={props.layout.guides} keyed={false}>
          {(guide) => <Straight at={guide().line} />}
        </For>
      </g>
      <g clip-path={`url(#${clip})`} fill="none" stroke-linejoin="round">
        <For each={props.shadows} keyed={false}>
          {(shadow) => (
            <g stroke={token(SHADOW_TOKENS[shadow().colour])}>
              <For each={shadow().chart.curves} keyed={false}>
                {(curve) => (
                  <path
                    d={pathOf(props.layout, curve())}
                    stroke-width="1.5"
                    stroke-dasharray={
                      curve().dashed
                        ? DASHES
                        : written(SHADOW_DASHES[shadow().colour])
                    }
                    opacity={curve().colour === "ring" ? 0.5 : undefined}
                  />
                )}
              </For>
            </g>
          )}
        </For>
      </g>
      <For each={props.shadows} keyed={false}>
        {(shadow) => (
          <Show when={placeOf(props.layout, shadow().chart.point)}>
            {(at) => (
              <circle
                cx={at().x}
                cy={at().y}
                r="4.5"
                fill={token(SHADOW_TOKENS[shadow().colour])}
              />
            )}
          </Show>
        )}
      </For>
      <g clip-path={`url(#${clip})`} fill="none" stroke-linejoin="round">
        <For each={fromBackToFront(props.chart.curves)} keyed={false}>
          {(curve) => (
            <CurveOf
              curve={curve()}
              dash={dashOf(curve(), props.chart.curves)}
              layout={props.layout}
            />
          )}
        </For>
      </g>
      <For each={props.layout.guides} keyed={false}>
        {(guide) => (
          <SvgText
            text={guide().text}
            x={guide().at[0]}
            y={guide().at[1]}
            anchor={guide().end ? "end" : "start"}
            class={[
              "fill-muted-foreground stroke-card stroke-4 [paint-order:stroke] [stroke-linejoin:round]",
              { "font-mono": guide().isUpright },
            ]}
          />
        )}
      </For>
      <Show when={props.layout.point}>
        {(point) => (
          <>
            <line
              x1={point().x}
              y1={point().y}
              x2={point().x}
              y2={props.layout.foot}
              class="stroke-red"
              stroke-dasharray="2 3"
            />
            <circle
              cx={point().x}
              cy={point().y}
              r="5.5"
              class="fill-red stroke-card stroke-2"
            />
          </>
        )}
      </Show>
    </>
  );
}

const placeOf = (layout: Layout, point: Chart["point"]) =>
  point && layout.placeOf(point);

const Straight = (props: { at: readonly [number, number, number, number] }) => (
  <line x1={props.at[0]} y1={props.at[1]} x2={props.at[2]} y2={props.at[3]} />
);

const CurveOf = (props: { curve: Curve; dash?: string; layout: Layout }) => (
  <path
    d={pathOf(props.layout, props.curve)}
    stroke={token(props.curve.colour)}
    stroke-width={props.curve.width ?? 2}
    stroke-dasharray={props.dash}
  />
);

function Axes(props: { chart: Chart; layout: Layout }) {
  const area = () => props.layout.area;
  return (
    <>
      <g class="stroke-grid">
        <For each={props.layout.x} keyed={false}>
          {(number) => (
            <Straight
              at={[number().at, area().top, number().at, area().bottom]}
            />
          )}
        </For>
        <For each={props.layout.y} keyed={false}>
          {(number) => (
            <Straight
              at={[area().left, number().at, area().right, number().at]}
            />
          )}
        </For>
      </g>
      <g class="stroke-ring">
        <Show when={props.layout.zero.x}>
          {(x) => <Straight at={[x(), area().top, x(), area().bottom]} />}
        </Show>
        <Show when={props.layout.zero.y}>
          {(y) => <Straight at={[area().left, y(), area().right, y()]} />}
        </Show>
      </g>
      <g class="fill-hour font-mono">
        <g text-anchor="middle">
          <For each={props.layout.x} keyed={false}>
            {(number) => (
              <text x={number().at} y={area().bottom + 14}>
                {number().text}
              </text>
            )}
          </For>
        </g>
        <g text-anchor="end">
          <For each={props.layout.y} keyed={false}>
            {(number) => (
              <text x={area().left - 4} y={number().at + 4}>
                {number().text}
              </text>
            )}
          </For>
        </g>
      </g>
      <SvgText
        text={props.chart.y.title}
        x={0}
        y={11}
        class="fill-muted-foreground"
      />
      <SvgText
        text={props.chart.x.title}
        x={area().right}
        y={area().bottom + 34}
        anchor="end"
        class="fill-muted-foreground"
      />
    </>
  );
}

const Bars = (props: { chart: Chart; layout: Layout }) => (
  <For each={props.chart.bars ?? []} keyed={false}>
    {(bar, i) => {
      const place = () => props.layout.bars[i];
      return (
        <>
          <rect
            {...place()}
            rx="3"
            fill={token(bar().isCurrent ? "accent-red" : bar().colour)}
            opacity={bar().isCurrent ? 1 : 0.55}
          />
          <text
            x={place().x + place().width / 2}
            y={props.layout.area.bottom + 14}
            text-anchor="middle"
            class="fill-foreground"
          >
            {bar().name}
          </text>
        </>
      );
    }}
  </For>
);
