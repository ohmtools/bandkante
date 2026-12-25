import type { State } from "~/lib/device";
import type { Language } from "~/lib/language";
import type { Particles } from "~/lib/particles";

/** What the picture of the device shows */
export interface View<S extends State = State> {
  state: S;
  particles: Particles;
  /** Read head or cut, 0 to 1 over the device */
  head: number | null;
  /** Seconds into the thought experiment, which stands in place of the device */
  thought: number | null;
  language: Language;
}
