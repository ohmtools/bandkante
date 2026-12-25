import type { State } from "~/lib/device";
import type { Language } from "~/lib/language";

/** What stands over the carriers */
export interface View<S extends State = State> {
  state: S;
  /** Read head or cut, 0 to 1 over the device */
  head: number | null;
  language: Language;
}
