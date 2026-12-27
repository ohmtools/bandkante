import { Check, Ghost, Trash2, Undo2 } from "@lucide/solid";
import { createMemo, createSignal, For, Show } from "solid-js";

import { Subscripted } from "~/components/formula";
import { IconButton } from "~/components/ohmtools/icon-button";
import { Button } from "~/components/ui/button";
import {
  type Colour,
  COLOURS,
  type Difference,
  differencesOf,
  type Shadow,
} from "~/lib/shadows";
import { useApp } from "~/state/app";
import { language, text } from "~/state/language";

import { Dot, LineOf } from "./dot";

const DOUBLE_PRESS = 500;

const nameOf = (colour: Colour) => text(`shadowColors.${colour}`);

/** The shadows of the simulation, in the order in which they were frozen */
export default function ShadowList() {
  const { shadows } = useApp();
  let list!: HTMLDivElement;
  const [recoloured, setRecoloured] = createSignal<string>();
  let deleted = -Infinity;
  /** The next shadow moves under the pointer, and the second half of a double press would take it, too. */
  const deleteOne = (event: MouseEvent, id: string) => {
    const isByKey = event.detail === 0;
    if (!isByKey && event.timeStamp - deleted < DOUBLE_PRESS) return;
    deleted = event.timeStamp;
    without(() => shadows.remove(id));
  };
  /** The pressed button is gone afterwards, and the focus with it. */
  const without = (act: () => void) => {
    list.focus();
    act();
  };
  return (
    <div ref={list} tabindex={-1} class="flex flex-col gap-2 outline-none">
      <div class="flex min-h-8 items-center justify-between gap-2">
        <h2 class="text-base font-semibold">{text("shadow")}</h2>
        <Show when={shadows.list().length > 1}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => without(shadows.clear)}
          >
            {text("shadowDeleteAll")}
          </Button>
        </Show>
      </div>
      <Show
        when={shadows.list().length}
        fallback={
          <>
            <p class="text-muted-foreground">{text("shadowEmpty")}</p>
            <Button
              variant="secondary"
              class="self-start"
              onClick={() => without(shadows.freeze)}
            >
              <Ghost />
              {text("shadow")}
            </Button>
          </>
        }
      >
        <ul class="divide-y">
          <For each={shadows.list()} keyed={(shadow) => shadow.id}>
            {(shadow, index) => (
              <Row
                shadow={shadow()}
                number={index() + 1}
                isRecoloured={recoloured() === shadow().id}
                onRecolour={() =>
                  setRecoloured((id) =>
                    id === shadow().id ? undefined : shadow().id,
                  )
                }
                onDelete={(event) => deleteOne(event, shadow().id)}
              />
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

function Row(props: {
  shadow: Shadow;
  number: number;
  isRecoloured: boolean;
  onRecolour: () => void;
  onDelete: (event: MouseEvent) => void;
}) {
  const app = useApp();
  const differences = createMemo(() =>
    differencesOf(
      app.simulation(),
      props.shadow,
      { params: app.settings(), constants: app.constants.changed() },
      language(),
    ),
  );
  return (
    <li class="py-1.5">
      <div class="flex items-center gap-1">
        <IconButton
          name={`${text("shadowColor")}: ${nameOf(props.shadow.color)}`}
          variant="ghost"
          aria-expanded={props.isRecoloured ? "true" : "false"}
          onClick={() => props.onRecolour()}
        >
          <Dot colour={props.shadow.color} class="size-4" />
        </IconButton>
        <div class="min-w-0 flex-1">
          <p class="flex items-center gap-2 text-xs text-muted-foreground">
            {text("shadowName", { n: String(props.number) })}
            <LineOf colour={props.shadow.color} />
          </p>
          <Show
            when={differences().length}
            fallback={<p class="text-muted-foreground">{text("shadowSame")}</p>}
          >
            <p>
              <For each={differences()} keyed={false}>
                {(difference, index) => (
                  <>
                    {index ? ", " : ""}
                    <Written difference={difference()} />
                  </>
                )}
              </For>
            </p>
          </Show>
        </div>
        <IconButton
          name={text("shadowApply")}
          variant="ghost"
          aria-disabled={differences().length ? undefined : "true"}
          onClick={() => app.shadows.apply(props.shadow)}
        >
          <Undo2 />
        </IconButton>
        <IconButton
          name={text("shadowDelete")}
          variant="ghost"
          onClick={(event) => props.onDelete(event)}
        >
          <Trash2 />
        </IconButton>
      </div>
      <Show when={props.isRecoloured}>
        <div
          role="group"
          aria-label={text("shadowColor")}
          class="flex flex-wrap gap-1 pt-1"
        >
          <For each={COLOURS}>
            {(colour) => (
              <Button
                variant="ghost"
                size="icon-sm"
                class="rounded-full"
                aria-label={nameOf(colour)}
                aria-pressed={props.shadow.color === colour ? "true" : "false"}
                onClick={() => app.shadows.setColour(props.shadow.id, colour)}
              >
                <Dot colour={colour} class="size-5">
                  <Show when={props.shadow.color === colour}>
                    <Check class="size-3.5 text-background" />
                  </Show>
                </Dot>
              </Button>
            )}
          </For>
        </div>
      </Show>
    </li>
  );
}

const Written = (props: { difference: Difference }) => (
  <Show
    when={typeof props.difference === "object" && props.difference}
    fallback={props.difference as string}
  >
    {(difference) => (
      <span class="font-mono">
        <Subscripted text={difference().symbol} />
        {` = ${difference().value}`}
      </span>
    )}
  </Show>
);
