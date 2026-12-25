import { For } from "solid-js";

import { subscripts } from "~/lib/subscripts";

/** A text in which "U_CE" has a lowered index; a screen reader says "UCE". */
export const Subscripted = (props: { text: string }) => (
  <span>
    <For each={subscripts(props.text)}>
      {(part) => (typeof part === "string" ? part : <sub>{part.lowered}</sub>)}
    </For>
  </span>
);
