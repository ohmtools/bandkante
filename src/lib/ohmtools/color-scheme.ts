// ohmtools/design: solid/src/lib/ohmtools/color-scheme.ts (copied by `ohmtools-design add`, do not edit)
import { makeMediaQueryListener } from "@solid-primitives/media";

const DARK = "(prefers-color-scheme: dark)";

/** Keeps the class `dark` in step with the device. Called once, before anything is shown. */
export function followColorScheme() {
  const device = matchMedia(DARK);
  const follow = () =>
    document.documentElement.classList.toggle("dark", device.matches);
  follow();
  makeMediaQueryListener(device, follow);
}
