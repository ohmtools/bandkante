import type { ComponentProps } from "@solidjs/web";
import { createMemo, For } from "solid-js";

import { subscripts } from "~/lib/subscripts";

/** How far an index hangs below its line; what follows it rises by as much. */
const LOWER = 0.3;

/** A text in a picture in which "U_CE" has a lowered index */
export function SvgText(props: {
  text: string;
  x: number;
  y: number;
  anchor?: "start" | "end";
  class?: ComponentProps<"text">["class"];
}) {
  const text = createMemo(() => props.text);
  const parts = createMemo(() => {
    const all = subscripts(text());
    return all.map((part, i) => {
      const isAfterIndex = i > 0 && typeof all[i - 1] !== "string";
      return typeof part === "string"
        ? { text: part, by: isAfterIndex ? -LOWER : 0 }
        : { text: part.lowered, by: LOWER, isIndex: true };
    });
  });
  return (
    <text
      x={props.x}
      y={props.y}
      text-anchor={props.anchor}
      class={props.class}
    >
      <For each={parts()} keyed={false}>
        {(part) => (
          <tspan
            dy={`${part().isIndex ? part().by / 0.8 : part().by}em`}
            font-size={part().isIndex ? "80%" : undefined}
          >
            {part().text}
          </tspan>
        )}
      </For>
    </text>
  );
}
