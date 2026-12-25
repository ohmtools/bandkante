import type { JSX } from "@solidjs/web";
import { createMemo, Show } from "solid-js";

import { Subscripted } from "~/components/formula";
import { type Effect, EFFECTS, textOf } from "~/lib/texts/effects";
import { writtenReference } from "~/lib/texts/references";
import { useApp } from "~/state/app";
import { inLanguage, language } from "~/state/language";

/** What the device shows, said again when it changes */
export function EffectCard(props: {
  label?: string;
  note?: string;
  children?: JSX.Element;
}) {
  const app = useApp();
  const effect = createMemo(() => EFFECTS[app.simulation()][app.effect()]);
  return (
    <section
      aria-live="polite"
      class="rounded-lg border bg-card p-3 text-sm text-card-foreground"
    >
      <Show when={props.label}>
        <p class="mb-1 text-xs text-muted-foreground">{props.label}</p>
      </Show>
      <div class="flex items-center gap-2">
        <span class="size-2 shrink-0 rounded-full bg-red forced-color-adjust-none" />
        <Title effect={effect()} class="font-semibold" />
      </div>
      <p class="mt-1">
        <Subscripted text={inLanguage(textOf(effect(), app.settings()))} />
      </p>
      <Show when={props.note}>
        <p class="mt-1 text-xs text-muted-foreground">{props.note}</p>
      </Show>
      <Show when={writtenReference(effect(), language())}>
        {(reference) => (
          <p class="mt-1 font-mono text-xs text-muted-foreground">
            {reference()}
          </p>
        )}
      </Show>
      {props.children}
    </section>
  );
}

/** What else holds, after a line */
export function Hint(props: { effect: Effect }) {
  const { settings } = useApp();
  return (
    <div class="mt-2 border-t pt-2 text-xs">
      <div class="flex items-center">
        <Title effect={props.effect} class="font-medium" />
      </div>
      <p class="mt-0.5 text-muted-foreground">
        <Subscripted text={inLanguage(textOf(props.effect, settings()))} />
      </p>
    </div>
  );
}

const Title = (props: { effect: Effect; class: string }) => (
  <>
    <span class={["min-w-0 flex-1", props.class]}>
      <Subscripted text={inLanguage(props.effect.title)} />
    </span>
    <Show when={props.effect.id}>
      <span class="font-mono text-xs text-muted-foreground">
        {props.effect.id}
      </span>
    </Show>
  </>
);
