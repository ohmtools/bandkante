// ohmtools/design: solid/src/lib/ohmtools/late.ts (copied by `ohmtools-design add`, do not edit)
import { type Accessor, createRoot, createSignal } from "solid-js";

const asks: (() => Promise<void>)[] = [];

const PAUSE = 2000;
const pause = () => new Promise((over) => setTimeout(over, PAUSE));
const nextPaint = () =>
  new Promise((shown) => requestAnimationFrame(() => setTimeout(shown)));

const [lost, setLost] = createRoot(() => createSignal(0));
/**
 * How many parts have failed although the server answers: a new version may have other files, and WebKit never asks again
 * for one that a part imports. Then only the page loaded anew brings them.
 */
export { lost };

// `navigator.onLine` does not know, and a service worker answers for the server, but not to `HEAD`.
const isServerThere = () =>
  fetch(location.pathname, {
    method: "HEAD",
    cache: "no-store",
    signal: AbortSignal.timeout(PAUSE),
  }).then(
    // A static one answers 404 to an address that only the app knows, and sends the app along.
    ({ status }) => status < 500,
    () => false,
  );

/** For `lazy` too: a page whose code fails to load takes the whole app with it. */
export async function untilLoaded<Parts>(
  load: () => Promise<Parts>,
): Promise<Parts> {
  // How often in a row although the server answers
  for (let failures = 0; ;) {
    try {
      return await load();
    } catch {
      const [isThere] = await Promise.all([
        failures > 1 || isServerThere(),
        pause(),
      ]);
      failures = isThere ? failures + 1 : 0;
      if (failures === 2) setLost((parts) => parts + 1);
    }
  }
}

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
