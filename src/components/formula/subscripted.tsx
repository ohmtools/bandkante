import { type Accessor, For, Show } from "solid-js";

import { subscripts, type TextPart } from "~/lib/subscripts";

/** A text in which "U_CE" has a lowered index; a screen reader says "UCE". */
export const Subscripted = (props: { text: string }) => (
  <span>
    <For each={subscripts(props.text)} keyed={false}>
      {(part) => (
        <Show when={loweredIn(part)} fallback={part() as string}>
          {(index) => <sub>{index()}</sub>}
        </Show>
      )}
    </For>
  </span>
);

const loweredIn = (part: Accessor<TextPart>) => {
  const shown = part();
  return typeof shown === "string" ? undefined : shown.lowered;
};
