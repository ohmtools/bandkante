// ohmtools/design: solid/src/components/ohmtools/app-shell-parts.ts (copied by `ohmtools-design add`, do not edit)
import { keepFieldsAboveKeyboard } from "~/lib/ohmtools/keyboard";
import { stopAtTexts } from "~/lib/ohmtools/text-stops";

export { Toasters } from "~/components/ui/toast";

/** For who types, and for who goes through the page by Tab */
export function helpKeys() {
  const stop = [keepFieldsAboveKeyboard(), stopAtTexts()];
  return () => stop.forEach((one) => one());
}
