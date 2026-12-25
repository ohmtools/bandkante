import { registerSW } from "virtual:pwa-register";

import { toast } from "~/lib/ohmtools/toasts";

import { text } from "./language";

/** Time enough to install a new version */
const LATER = 5000;

/** Keeps the app on the device. A new version waits until the person wants it. */
export function keepOffline() {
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
    void toast(text("updateReady"), {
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
