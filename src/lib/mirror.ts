import type { Settings } from "~/lib/parameters";
import { QUANTITIES, type Quantity } from "~/lib/quantities";

/** pnp and pFET are computed as npn and nFET of swapped silicon. What is shown has the other carriers and these signs turned. */
const TURNED: ReadonlySet<Quantity> = new Set<Quantity>([
  ...(["UBE", "UCE", "UGS", "UDS", "UBS"] as const),
  ...(["jE", "jB", "jC", "jnE", "jpE", "jnC", "jpC", "jBC", "jRLZ"] as const),
  ...(["jInjected", "jForward"] as const),
  ...(["ID", "Ich", "IBD", "Uth", "Ut0", "UDSsat", "psis", "Uox"] as const),
]);

export const isMirrored = (settings: Settings) =>
  "type" in settings && (settings.type === "pnp" || settings.type === "pfet");

/** A computed voltage or current with its real sign, or a shown one as it is computed */
export const real = (value: number, settings: Settings) =>
  isMirrored(settings) ? -value + 0 : value;

/** The same for the value of any quantity */
export const turned = (
  quantity: Quantity,
  value: number,
  settings: Settings,
) => (TURNED.has(quantity) ? real(value, settings) : value);

/** A curve with its real sign. A loop, for `map` takes several times as long, in every frame. */
export function negated(values: Float64Array) {
  const turned = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) turned[i] = -values[i];
  return turned;
}

/** The quantity that is shown for a computed one */
export const mirrorOf = (quantity: Quantity, settings: Settings): Quantity =>
  (isMirrored(settings) && QUANTITIES[quantity].mirrored) || quantity;
