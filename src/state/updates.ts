import { registerSW } from "virtual:pwa-register";

import { toast } from "~/lib/ohmtools/toasts";

import { text } from "./language";

/** Keeps the app on the device. A new version waits until the person wants it. */
export function keepOffline() {
  const takeOver = registerSW({
    onNeedRefresh: () =>
      void toast(text("updateReady"), {
        id: "update",
        duration: Infinity,
        action: { label: text("reload"), onAction: () => void takeOver() },
      }),
  });
}
