import { ChartLine, X } from "@lucide/solid";
import { createMediaQuery } from "@solid-primitives/media";
import { createEffect, createUniqueId, Show, useContext } from "solid-js";

import { Whole } from "~/components/bench/whole";
import { IconButton } from "~/components/ohmtools/icon-button";
import { Button } from "~/components/ui/button";
import { QUERIES } from "~/lib/ohmtools/steps";
import { WordsContext } from "~/lib/ohmtools/words-context";
import { useApp } from "~/state/app";
import { inLanguage, text } from "~/state/language";

import {
  BackAndNext,
  Body,
  Count,
  createShowChart,
  Moving,
  Title,
  Warning,
} from "./parts";

const BUTTON = "short:size-8";

/** The guide below 64rem, in the bench: what it sets has to stay in sight. */
export default function GuideCard(props: { onClosed: () => void }) {
  const { guide, panels } = useApp();
  const words = useContext(WordsContext);
  const isShort = createMediaQuery(QUERIES.short);
  const showChart = createShowChart();
  const heading = createUniqueId();
  let card: HTMLElement | undefined;
  let scroller!: HTMLDivElement;
  createEffect(
    () => {
      guide.step();
      return card?.contains(document.activeElement);
    },
    (hadFocus) => {
      scroller.scrollTo(0, 0);
      // The step before may have taken along what had it.
      if (hadFocus && document.activeElement === document.body)
        scroller.focus();
    },
  );
  return (
    <section
      ref={(element) => (card = element)}
      aria-labelledby={heading}
      class="rounded-lg border bg-card p-3 text-card-foreground short:py-1.5"
    >
      <h2 id={heading} class="sr-only">
        {text("guide")}
      </h2>
      <div class="flex flex-wrap items-center justify-end gap-1">
        <Show
          when={isShort()}
          fallback={
            <Whole class="flex-1">
              <Count />
            </Whole>
          }
        >
          <span class="sr-only">
            <Count />
          </span>
          <Moving class="min-w-0 flex-1 truncate">
            <Title />
          </Moving>
        </Show>
        <Show when={guide.offersChart()}>
          <IconButton
            name={text("guideShowChart")}
            variant="ghost"
            class={BUTTON}
            onClick={showChart}
          >
            <ChartLine />
          </IconButton>
        </Show>
        <Button variant="ghost" class="px-2.5 short:h-8" onClick={guide.apply}>
          {text("guideApply")}
        </Button>
        <IconButton
          name={words().close}
          variant="ghost"
          class={BUTTON}
          onClick={() => {
            panels.hide("guide");
            props.onClosed();
          }}
        >
          <X />
        </IconButton>
        <BackAndNext class={BUTTON} />
      </div>
      {/* With the focus on it the arrow keys scroll it. */}
      <div
        ref={scroller}
        tabindex={0}
        role="group"
        aria-label={inLanguage(guide.step().title)}
        class="mt-2 max-h-[clamp(4rem,100dvh-40.75rem,7rem)] overflow-y-auto rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 compact:max-h-40 short:mt-1 short:max-h-10"
      >
        <Show when={!isShort()}>
          <Warning />
        </Show>
        <Moving>
          <Show when={!isShort()}>
            <Title />
          </Show>
          <Body atomsHeight={90} />
        </Moving>
      </div>
    </section>
  );
}
