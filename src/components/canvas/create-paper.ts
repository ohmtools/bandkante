import { createEventListener } from "@solid-primitives/event-listener";
import {
  makeMediaQueryListener,
  usePrefersDark,
} from "@solid-primitives/media";
import { createResizeObserver } from "@solid-primitives/resize-observer";
import { createSingletonRoot } from "@solid-primitives/rootless";
import { isServer } from "@solidjs/web";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
} from "solid-js";

import { type Paper, paperOf, type Token, TOKENS } from "./paper";
import { fontOf } from "./text";

function createDensity() {
  const [density, setDensity] = createSignal(isServer ? 1 : devicePixelRatio);
  // On another screen it changes alone, and no size observer tells.
  createEffect(density, (now) =>
    makeMediaQueryListener(`(resolution: ${now}dppx)`, () =>
      setDensity(devicePixelRatio),
    ),
  );
  return density;
}

/** With a text, or every file of the font would be fetched */
const isLoaded = (font: string) => document.fonts.check(font, "0→");
const load = (font: string) => document.fonts.load(font, "0→");

/** Counts up when fonts have come: a canvas neither waits for them nor is drawn anew. */
function createFonts() {
  const [loaded, setLoaded] = createSignal(0);
  const whenThere = (fonts: string[]) => {
    const missing = fonts.filter((font) => !isLoaded(font));
    if (missing.length > 0)
      Promise.all(missing.map(load)).then(
        () => setLoaded((count) => count + 1),
        () => {},
      );
  };
  onSettled(() => {
    whenThere([fontOf("number"), fontOf("name"), fontOf("title")]);
    // The symbols can wait until the first picture is there.
    import("katex/dist/katex.min.css").then(
      () => whenThere([fontOf("symbol")]),
      () => {},
    );
  });
  return loaded;
}

const useScreen = createSingletonRoot(() => {
  const isDark = usePrefersDark();
  const ink = createMemo((): Paper["ink"] => {
    isDark();
    if (isServer) return () => "";
    const style = getComputedStyle(document.documentElement);
    const colours = Object.fromEntries(
      TOKENS.map((token) => [token, style.getPropertyValue(`--${token}`)]),
    ) as Record<Token, string>;
    // Mixed with `transparent`, a colour of opacity 0 would be black, and a gradient towards it dirty.
    return (token, opacity = 1) =>
      opacity === 1
        ? colours[token]
        : `rgb(from ${colours[token]} r g b / calc(alpha * ${opacity}))`;
  });
  return { density: createDensity(), fonts: createFonts(), ink };
});

/** As large as the box around the canvas in whole px, undefined while that has no size; another one when size, density, colours or fonts change, or when the browser had taken the canvas away */
export function createPaper(
  canvas: Accessor<HTMLCanvasElement | undefined>,
): Accessor<Paper | undefined> {
  const [size, setSize] = createSignal({ width: 0, height: 0 });
  createResizeObserver(
    () => canvas()?.parentElement,
    ({ width, height }) =>
      setSize({ width: Math.round(width), height: Math.round(height) }),
  );
  const [restored, setRestored] = createSignal(0);
  createEventListener(canvas, "contextrestored", () =>
    setRestored((count) => count + 1),
  );
  const { density, fonts, ink } = useScreen();
  return createMemo(() => {
    fonts();
    restored();
    const { width, height } = size();
    const context = canvas()?.getContext("2d");
    if (!context || !width || !height) return undefined;
    return paperOf({
      context,
      width,
      height,
      density: density(),
      ink: ink(),
    });
  });
}
