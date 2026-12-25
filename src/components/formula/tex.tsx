import { Errored, lazy, Loading } from "solid-js";

const nextPicture = () =>
  new Promise((shown) => requestAnimationFrame(() => setTimeout(shown)));

// Asks again for each formula as long as it could not be loaded.
const Katex = lazy(async () => {
  // The device comes first.
  await nextPicture();
  return import("./katex");
});

/** A formula as it is written by hand. Its place is empty until KaTeX is there, and holds the source without it. */
export const Tex = (props: { tex: string }) => (
  // With a parameter Solid leaves the error out of the console: to be offline is no mistake.
  <Errored
    fallback={(_error) => (
      <span class="font-mono text-xs wrap-anywhere">{props.tex}</span>
    )}
  >
    <Loading>
      <Katex tex={props.tex} />
    </Loading>
  </Errored>
);
