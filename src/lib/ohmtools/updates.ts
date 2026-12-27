// ohmtools/design: solid/src/lib/ohmtools/updates.ts (copied by `ohmtools-design add`, do not edit)
import { createEffect, createMemo, onSettled } from "solid-js";
import { lost } from "./late";
import { reloadNewest, takeWaiting } from "./newest";
import { createStandingToast } from "./standing-toast";

const HOUR = 3_600_000;
/** Time enough to install a new version */
const LATER = 5000;

interface FollowOptions {
  /** The worker that the page came from, if one served it. Another tab may have let in a newer one since. */
  from?: ServiceWorker | null;
  /** Says that there is a new version, again if it is called again */
  offer: (accept: () => void) => void;
  /** Whether nothing would be lost by loading the page anew right now */
  isAtRest: () => boolean;
  reload: () => void;
}

/**
 * Offers each new version as soon as it waits. Where the person accepts it, the page is loaded anew. The other
 * tabs go along if nothing is lost by it, else they offer it, too.
 */
export function followUpdates(
  registration: ServiceWorkerRegistration,
  { from, offer, isAtRest, reload }: FollowOptions,
) {
  // The very first worker is no new version.
  const known = new WeakSet<ServiceWorker>();
  const { active, waiting, installing } = registration;
  const first = from ?? active ?? waiting ?? installing;
  if (first) known.add(first);

  let isWanted = false;
  const accept = () => {
    if (isWanted) return;
    isWanted = true;
    void takeWaiting(registration, reload);
  };

  /** WebKit now and then installs one without any event: so this may be called at any time. */
  function look() {
    const { installing, waiting, active } = registration;
    for (const worker of [installing, waiting, active]) {
      if (!worker || known.has(worker)) continue;
      known.add(worker);
      const react = () => {
        if (worker.state === "installed") offer(accept);
        // Another tab has let it in: nothing waits any more.
        if (worker.state !== "activated" || isWanted) return;
        if (isAtRest()) accept();
        else offer(accept);
      };
      worker.addEventListener("statechange", react);
      react();
    }
  }
  registration.addEventListener("updatefound", look);
  look();
  return look;
}

/** An app may stay open for days: once an hour it asks for a new version, only while it is looked at. */
export function askHourly(ask: () => void) {
  let last = Date.now();
  const look = () => {
    if (document.visibilityState !== "visible" || !navigator.onLine) return;
    // The device's clock may be set back.
    if (Math.abs(Date.now() - last) < HOUR) return;
    last = Date.now();
    ask();
  };
  document.addEventListener("visibilitychange", look);
  setInterval(look, HOUR / 6);
}

interface Offer {
  because: "updateReady" | "partMissing";
  accept: () => void;
}

interface OfflineOptions {
  /** `partMissing`: a part of the app does not load */
  text: (key: "updateReady" | "partMissing" | "reload") => string;
  /**
   * Whether nothing would be lost by loading the page anew right now: then it goes along when another tab lets a new
   * version in. Without it the page only offers that.
   */
  isAtRest?: () => boolean;
  onRegistered?: (registration: ServiceWorkerRegistration) => void;
}

/**
 * Keeps the app on the device and offers each new version, which waits until the person wants it. Offers to load the
 * page anew, too, where nothing else brings a part of it. Called by a component. `address`: that of the service
 * worker, which waits for the message `SKIP_WAITING`, as Workbox's does
 */
export function createOffline(address: string, options: OfflineOptions) {
  const { text, isAtRest = () => false, onRegistered = () => {} } = options;
  const offer = createStandingToast("update", (given: Offer) => ({
    title: text(given.because),
    action: { label: text("reload"), onAction: given.accept },
  }));
  // Only one more is a reason to say it again, not one that has come.
  const most = createMemo<number>((before = 0) =>
    lost() ? Math.max(before, lost()) : 0,
  );
  createEffect(most, (parts) => {
    if (!parts) return undefined;
    return offer({ because: "partMissing", accept: reloadNewest });
  });

  async function register() {
    const { serviceWorker } = navigator;
    const from = serviceWorker.controller;
    const registration = await serviceWorker.register(address, {
      updateViaCache: "none",
    });
    const look = followUpdates(registration, {
      from,
      offer: (accept) => offer({ because: "updateReady", accept }),
      // On the first visit no worker serves the page: there a new one gets in by itself, not because a tab wants it.
      isAtRest: () => !!serviceWorker.controller && isAtRest(),
      reload: () => location.reload(),
    });
    const lookLater = () => setTimeout(look, LATER);
    lookLater();
    // Without an answer: another time
    askHourly(() => void registration.update().then(lookLater, () => {}));
    return registration;
  }
  onSettled(() => {
    // Private windows of some browsers have none, and Vite's own server serves none.
    if (import.meta.hot || !("serviceWorker" in navigator)) return;
    // Refused, the next start tries again.
    register().then(onRegistered, () => {});
  });
}
