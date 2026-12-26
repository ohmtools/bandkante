// ohmtools/design: solid/src/lib/ohmtools/late.ts (copied by `ohmtools-design add`, do not edit)
import { type Accessor, createRoot, createSignal } from "solid-js";

const asks: (() => Promise<void>)[] = [];

const pause = (ms: number) => new Promise((over) => setTimeout(over, ms));
const nextPaint = () =>
  new Promise((shown) => requestAnimationFrame(() => setTimeout(shown)));

/** For `lazy` too: a page whose code fails to load takes the whole app with it. */
export const untilLoaded = <Parts>(
  load: () => Promise<Parts>,
): Promise<Parts> =>
  load().catch(() => pause(2000).then(() => untilLoaded(load)));

/**
 * Code that the first paint does without. Whoever reads it first asks for it, and gets `undefined` until
 * it is there. `lazy` would keep back what already stands, such as the button of a menu.
 */
export function late<Parts extends object>(
  load: () => Promise<Parts>,
): Accessor<Parts | undefined> {
  const [parts, setParts] = createRoot(() => createSignal<Parts>());
  let asked: Promise<void> | undefined;
  const ask = () =>
    (asked ??= nextPaint()
      .then(() => untilLoaded(load))
      .then((there) => void setParts(() => there)));
  asks.push(ask);
  return () => {
    void ask();
    return parts();
  };
}

/** For tests, which look at what is there after it */
export const everythingLate = () => Promise.all(asks.map((ask) => ask()));
