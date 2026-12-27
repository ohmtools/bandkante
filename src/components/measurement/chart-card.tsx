import { createMemo, createSignal, Show, untrack } from "solid-js";

import { ChartPicture } from "~/components/chart/chart";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { withoutSubscripts } from "~/lib/subscripts";
import { useApp } from "~/state/app";
import { language, text } from "~/state/language";

import {
  chartOf,
  chartsOf,
  currentOverTime,
  hasChoice,
  isLogAtFirst,
  nameOf,
} from "./charts";
import { Choice } from "./choice";

const CARD = "rounded-lg border bg-card px-3 pt-1 pb-3 text-card-foreground";

/** By simulation and chart, until the page is loaded anew */
const [logs, setLogs] = createSignal<Readonly<Record<string, boolean>>>({});

/** The chart that is chosen, with the shadows of this simulation */
export function ChartCard() {
  const app = useApp();
  const name = () => text(nameOf(app.chart()));
  const key = () => `${app.simulation()}.${app.chart()}`;
  const options = createMemo(() => ({
    chart: app.chart(),
    language: language(),
    log: logs()[key()] ?? isLogAtFirst(app.chart()),
  }));
  const chart = createMemo(() => chartOf(app.moment(), options()));
  /** They keep pace with the numbers beside the chart, not with its curves. */
  const texts = createMemo(() => {
    app.numbers();
    options();
    const { values = "", note } = untrack(chart) ?? {};
    return { values, note };
  });
  const shadows = createMemo(() =>
    app.shadows.states().flatMap(({ colour, state }) => {
      const chart = chartOf(state, options());
      return chart ? [{ colour, chart }] : [];
    }),
  );
  return (
    <section class={CARD}>
      <div class="flex flex-wrap items-center justify-between pb-1">
        <Choice
          title={text("chartChoose")}
          name={`${text("chartChoose")}: ${withoutSubscripts(name())}`}
          options={chartsOf(app.simulation()).map((chart) => ({
            value: chart,
            text: text(nameOf(chart)),
          }))}
          value={app.chart()}
          onValueChange={app.setChart}
          variant="ghost"
          class="-ml-2 min-h-11 gap-1 pr-1! pl-2 text-left font-semibold wrap-anywhere hyphens-auto"
        />
        <Show when={hasChoice(app.chart())}>
          <Tabs
            value={options().log ? "log" : "linear"}
            onValueChange={(scale) =>
              setLogs((logs) => ({ ...logs, [key()]: scale === "log" }))
            }
          >
            <TabsList aria-label={text("scale")}>
              <TabsTrigger value="linear" class="px-1.5">
                {text("linear")}
              </TabsTrigger>
              <TabsTrigger value="log" class="px-1.5">
                {text("log")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </Show>
      </div>
      <Show when={chart()}>
        {(chart) => (
          <ChartPicture
            name={withoutSubscripts(name())}
            chart={{ ...chart(), ...texts() }}
            shadows={shadows()}
          />
        )}
      </Show>
    </section>
  );
}

/** While stored charge flows off */
export function CurrentCard() {
  const app = useApp();
  const chart = createMemo(() => {
    const change = app.current();
    return (
      change?.current &&
      currentOverTime(
        change.current,
        {
          until: app.clock.t(),
          now: app.clock.isRunning() ? app.moment().values.j : undefined,
          duration: change.duration,
          storage: change.storage,
        },
        language(),
      )
    );
  });
  return (
    <Show when={chart()}>
      {(chart) => (
        <section
          class={[
            CARD,
            "transition-opacity duration-[560ms] starting:opacity-0",
          ]}
        >
          <h3 class="py-2 text-sm font-semibold">{text("charts.current")}</h3>
          <ChartPicture
            name={text("charts.current")}
            chart={chart()}
            height={130}
          />
        </section>
      )}
    </Show>
  );
}
