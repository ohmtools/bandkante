import "katex/dist/katex.min.css";

import katex from "katex";
import { createEffect, createMemo } from "solid-js";

/** Only for `tex.tsx`, which loads it late */
export default function Katex(props: { tex: string }) {
  let formula!: HTMLSpanElement;
  // Often read anew with the numbers beside it, seldom another one
  const source = createMemo(() => props.tex);
  createEffect(source, (tex) => katex.render(tex, formula, { strict: false }));
  return <span ref={formula} />;
}
