// ohmtools/design: solid/src/lib/ohmtools/updates.ts (copied by `ohmtools-design add`, do not edit)
import { toast } from "./toasts";

/** `registerSW` of `virtual:pwa-register`, as far as it is needed here */
type Register = (options: {
  onNeedRefresh: () => void;
  onRegisteredSW: (
    url: string,
    registration: ServiceWorkerRegistration | undefined,
  ) => void;
}) => () => Promise<void>;

/** Time enough to install a new version */
const LATER = 5000;

/** Keeps the app on the device. A new version waits until the person wants it. */
export function keepOffline(
  registerSW: Register,
  text: (key: "updateReady" | "reload") => string,
) {
  let isOffered = false;
  const skipWaiting = registerSW({
    onNeedRefresh: offer,
    onRegisteredSW: (_, registration) => {
      // WebKit installs one now and then without any event.
      setTimeout(() => {
        const { controller } = navigator.serviceWorker;
        if (controller && registration?.waiting && !isOffered) offer();
      }, LATER);
    },
  });

  function offer() {
    isOffered = true;
    toast(text("updateReady"), {
      id: "update",
      duration: Infinity,
      action: { label: text("reload"), onAction: takeOver },
    });
  }
  function takeOver() {
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => location.reload(),
      { once: true },
    );
    void skipWaiting();
  }
}
