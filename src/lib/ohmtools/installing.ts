// ohmtools/design: solid/src/lib/ohmtools/installing.ts (copied by `ohmtools-design add`, do not edit)
import { createRoot, createSignal } from "solid-js";

/** What Chromium hands over instead of offering the app itself; good for one use */
type Offer = Event & { prompt: () => Promise<unknown> };

const [offer, setOffer] = createRoot(() => createSignal<Offer>());

/** From the start on: the offer comes before the settings are open, and only once */
export function catchOffer() {
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    setOffer(event as Offer);
  });
  addEventListener("appinstalled", () => setOffer(undefined));
}

export const isOffered = () => offer() !== undefined;

export function install() {
  void offer()?.prompt();
  setOffer(undefined);
}

/** iPhones and iPads never offer it */
export function isInstalledByHand() {
  const { userAgent, maxTouchPoints } = navigator;
  // An iPad calls itself a Mac
  const isOfApple =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return isOfApple && !matchMedia("(display-mode: standalone)").matches;
}
