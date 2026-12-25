import "katex/dist/katex.min.css";

import katex from "katex";
import { createEffect } from "solid-js";

/** Only for `tex.tsx`, which loads it late */
export default function Katex(props: { tex: string }) {
  let formula!: HTMLSpanElement;
  createEffect(
    () => props.tex,
    (tex) => katex.render(tex, formula, { strict: false }),
  );
  return <span ref={formula} />;
}
