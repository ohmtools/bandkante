import type { State } from "~/lib/device";
import { placesOf, type Span, WELL } from "~/lib/places";

/** Cells of the MOSFET: from the source along the channel to the drain, and below and above them the others */
export const [SOURCE, CHANNEL, PINCHED, DRAIN, SUBSTRATE, ACCUMULATION] = [
  0, 1, 2, 3, 4, 5,
];

export const SUBSTRATE_SPAN: Span = { u0: 0.03, u1: 0.97 };

/** Where carriers stand together on the screen: in the other devices the regions, from the left */
export function cellsOf(
  state: State,
  places = placesOf(state),
): readonly Span[] {
  if (state.simulation !== "mosfet") return places.regions;
  const share = state.pinchedOff / state.settings.L;
  const end = 1 - WELL - (1 - 2 * WELL) * share;
  return [
    { u0: 0, u1: WELL },
    { u0: WELL, u1: end },
    { u0: end, u1: 1 - WELL },
    { u0: 1 - WELL, u1: 1 },
    SUBSTRATE_SPAN,
    { u0: 0.2, u1: 0.8 },
  ];
}
