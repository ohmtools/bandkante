// ohmtools/design: solid/src/lib/ohmtools/color-scheme.ts (copied by `ohmtools-design add`, do not edit)
import { makeMediaQueryListener } from "@solid-primitives/media";

const DARK = "(prefers-color-scheme: dark)";

/** Keeps the class `dark` in step with the device; paper is light. Called once, before anything is shown. */
export function followColorScheme() {
  const device = matchMedia(DARK);
  const set = (isDark: boolean) =>
    document.documentElement.classList.toggle("dark", isDark);
  const follow = () => set(device.matches);
  follow();
  makeMediaQueryListener(device, follow);
  addEventListener("beforeprint", () => set(false));
  addEventListener("afterprint", follow);
}
