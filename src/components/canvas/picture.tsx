import { createEffect, createSignal, onSettled } from "solid-js";

import { cn } from "~/lib/utils";

import { createPaper } from "./create-paper";
import { begin, type Paper } from "./paper";

/**
 * Fills the box around it with what `draw` makes of `shows`, anew whenever that changes. Several lie on each
 * other so that only what moves is drawn in every frame: the one on top has the label, and all texts.
 */
export function Picture<Shown>(props: {
  label?: string;
  shows: Shown;
  draw: (paper: Paper, shown: Shown) => void;
  class?: string;
}) {
  let element!: HTMLCanvasElement;
  const [canvas, setCanvas] = createSignal<HTMLCanvasElement>();
  // Before, it has no box around it yet.
  onSettled(() => void setCanvas(element));
  const paper = createPaper(canvas);
  createEffect(
    () => ({ paper: paper(), shown: props.shows, draw: props.draw }),
    ({ paper, shown, draw }) => {
      if (!paper) return;
      begin(paper);
      draw(paper, shown);
    },
  );
  return (
    <canvas
      ref={element}
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
      class={cn("absolute top-0 left-0 select-none", props.class)}
    />
  );
}
