import type { JSX } from "@solidjs/web";
import { ChevronLeft, ChevronRight } from "@lucide/solid";
import { createEffect, createMemo, Show } from "solid-js";

import { Subscripted } from "~/components/formula";
import { MEASUREMENT_BUTTON } from "~/components/header/header-actions";
import { IconButton } from "~/components/ohmtools/icon-button";
import { LENS_NAMES } from "~/lib/names";
import { slideIn } from "~/lib/ohmtools/motion";
import type { TextKey } from "~/lib/texts";
import { useApp } from "~/state/app";
import { inLanguage, text } from "~/state/language";

import { Atoms } from "./atoms";

export function Count() {
  const { guide } = useApp();
  return (
    <span class="font-mono text-xs text-muted-foreground">
      {text("guideStep", {
        i: String(guide.index() + 1),
        n: String(guide.count()),
      })}
    </span>
  );
}

export function BackAndNext(props: { class?: string }) {
  const { guide } = useApp();
  return (
    <>
      <IconButton
        name={text("guidePrevious")}
        variant="outline"
        class={props.class}
        aria-disabled={guide.index() ? undefined : "true"}
        onClick={guide.back}
      >
        <ChevronLeft />
      </IconButton>
      <IconButton
        name={text("guideNext")}
        variant="outline"
        class={props.class}
        aria-disabled={guide.index() + 1 < guide.count() ? undefined : "true"}
        onClick={guide.next}
      >
        <ChevronRight />
      </IconButton>
    </>
  );
}

/** Comes in from the side one goes to, and is told politely. */
export function Moving(props: { class?: string; children: JSX.Element }) {
  const { simulation, guide } = useApp();
  let box!: HTMLDivElement;
  const place = createMemo(() => ({ of: simulation(), index: guide.index() }));
  createEffect(place, (now, before) => {
    if (before?.of !== now.of || before.index === now.index) return;
    slideIn(box, now.index > before.index ? 1 : -1);
  });
  return (
    <div class={["overflow-x-clip", props.class]} aria-live="polite">
      <div ref={box}>{props.children}</div>
    </div>
  );
}

export function Title() {
  const { guide } = useApp();
  return (
    <h3 class="font-semibold">
      <Subscripted text={inLanguage(guide.step().title)} />
      <Show when={guide.step().effect}>
        {(number) => (
          <>
            {" "}
            <span class="font-mono text-xs font-normal text-muted-foreground">
              {number()}
            </span>
          </>
        )}
      </Show>
    </h3>
  );
}

/** What the step says, from where, and where it can be seen */
export function Body(props: { atomsHeight: number }) {
  const { guide } = useApp();
  const place = () => {
    const { chart, lens } = guide.step();
    if (chart)
      return text("guideLookChart", {
        name: text(`charts.${chart}` as TextKey),
      });
    if (lens) return text("guideLookLens", { name: text(LENS_NAMES[lens]) });
    return text("guideLookDevice");
  };
  return (
    <div class="flex flex-col gap-2">
      <p>
        <Subscripted text={inLanguage(guide.step().text)} />
      </p>
      <Show when={guide.reference()}>
        {(reference) => (
          <p class="font-mono text-xs text-muted-foreground">{reference()}</p>
        )}
      </Show>
      <p class="text-xs text-muted-foreground">
        {text("guideLook")} <Subscripted text={place()} />
      </p>
      <Show when={guide.step().atoms}>
        <Atoms
          name={inLanguage(guide.step().title)}
          height={props.atomsHeight}
        />
      </Show>
    </div>
  );
}

export function Warning() {
  const { constants } = useApp();
  return (
    <Show when={Object.keys(constants.changed()).length}>
      <p class="text-xs text-warning">{text("constantsInGuide")}</p>
    </Show>
  );
}

/** The button pressed may be gone with the guide: the focus goes to the one that closes the measurement. */
export function createShowChart() {
  const { guide } = useApp();
  return () => {
    document.getElementById(MEASUREMENT_BUTTON)?.focus();
    guide.showChart();
  };
}
