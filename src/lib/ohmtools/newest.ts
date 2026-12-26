// ohmtools/design: solid/src/lib/ohmtools/newest.ts (copied by `ohmtools-design add`, do not edit)
/** Without an answer of the new version's worker the page is loaded anew all the same. */
const PATIENCE = 3000;

/** Lets a waiting version in, if there is one, and loads the page anew. */
export async function takeWaiting(
  registration: ServiceWorkerRegistration | undefined,
  reload: () => void,
) {
  const waiting = registration?.waiting;
  if (waiting)
    await new Promise<void>((resolve) => {
      waiting.addEventListener("statechange", () => {
        if (waiting.state === "activated") resolve();
      });
      setTimeout(resolve, PATIENCE);
      waiting.postMessage({ type: "SKIP_WAITING" });
    });
  reload();
}

/** Loads the page anew: in the version that waits, if there is one. The old worker would bring the old one again. */
export async function reloadNewest() {
  // Private windows of some browsers have none.
  const registration = await navigator.serviceWorker
    ?.getRegistration()
    .catch(() => undefined);
  await takeWaiting(registration, () => location.reload());
}
