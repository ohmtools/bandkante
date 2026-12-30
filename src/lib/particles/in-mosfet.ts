import type { MosfetState } from "~/lib/mosfet/state";

import {
  ACCUMULATION,
  CHANNEL,
  DRAIN,
  PINCHED,
  SOURCE,
  SUBSTRATE,
} from "./cells";
import type { Hands } from "./hands";
import { CHANNEL_AT, type Group, kindsOf } from "./standing";
import { againstEachOther, CLIMBING, PACE, PULLED } from "./zones";

/** So far the channel has left the surface behind the pinch-off point. */
const LEFT_BY = 0.06;
const TO_THE_SURFACE = 4;

export function inMosfet(hands: Hands, state: MosfetState, groups: Group[]) {
  const { cells, draw, drawBetween, free, times, send } = hands;
  const [carrier, opposite] = kindsOf(state);
  const paceOf = (name: string) => PACE * hands.paceOf(name);
  const placeIn = (cell: number, u: number, v: number) => {
    const { u0, u1 } = cells[cell];
    return { cell, x: (u - u0) / (u1 - u0), v };
  };

  const enterFrom = (well: number) => {
    const v = hands.drawHeight(CHANNEL_AT);
    const edge = { cell: well, x: well === SOURCE ? 1 : 0 };
    const door = { ...edge, v };
    const beside = { cell: PINCHED, x: 0, v, moves: 1 };
    const stops = well === SOURCE ? [door] : [door, beside];
    send(carrier, edge, { stops, then: { into: CHANNEL } });
  };
  const leaveTo = (well: number) => {
    const isPinched = state.pinchedOff > 0;
    const end = { cell: CHANNEL, x: well === SOURCE ? 0 : 1 };
    const beside = {
      cell: PINCHED,
      x: 1,
      v: CHANNEL_AT.bottom + (isPinched ? LEFT_BY : 0),
      moves: isPinched ? PULLED : 1,
      isPulled: true,
    };
    const stops = well === SOURCE ? [end] : [end, beside];
    send(carrier, end, { stops, then: { into: well } });
  };

  const { Ich } = state.values;
  /** From where the current comes; without one from both sides */
  const originOf = () =>
    (Ich === 0 ? draw() < 0.5 : Ich > 0) ? SOURCE : DRAIN;
  const beyond = (well: number) => (well === SOURCE ? DRAIN : SOURCE);
  if (free(CHANNEL, carrier).length > 0)
    times(againstEachOther(state.settings.UDS, state.values.UT), () => {
      const well = draw() < 0.5 ? SOURCE : DRAIN;
      enterFrom(well);
      leaveTo(beyond(well));
    });

  for (const [name, well] of [
    ["source", SOURCE],
    ["drain", DRAIN],
  ] as const) {
    /** At the lower edge of the well, away from the channel */
    const drawU = () => {
      const u = drawBetween(0.84, 0.97);
      return well === SOURCE ? 1 - u : u;
    };
    times(paceOf(`${name} diode reverse`), () => {
      const at = placeIn(SUBSTRATE, drawU(), drawBetween(0.73, 0.77));
      const inWell = { ...at, v: 0.6, moves: PULLED, isPulled: true };
      hands.createPair(at, {
        [carrier]: { stops: [inWell], then: { into: well } },
      });
    });
    times(paceOf(`${name} diode forward`), () => {
      const [u, v] = [drawU(), drawBetween(0.55, 0.65)];
      const stops = [{ ...placeIn(SUBSTRATE, u, v), moves: CLIMBING }];
      send(carrier, placeIn(well, u, v), { stops, then: "recombines" });
      send(opposite, stops[0], { stops, then: "recombines" });
    });
  }

  for (const group of groups)
    if (group.cell === CHANNEL)
      hands.keepStored(group, {
        arriving: paceOf("channel"),
        towards: Ich < 0 ? "left" : "right",
        come: () => enterFrom(originOf()),
        go: () => leaveTo(beyond(originOf())),
      });
    else if (group.cell === ACCUMULATION)
      // The holes at the surface are those of the substrate.
      hands.keepStored(group, {
        come() {
          const { u0, u1 } = cells[ACCUMULATION];
          const goal = placeIn(SUBSTRATE, drawBetween(u0, u1), 0.4);
          const stops = [{ ...goal, moves: TO_THE_SURFACE }];
          send(opposite, goal, { stops, then: { into: ACCUMULATION } });
        },
        go() {
          const x = draw();
          const down = {
            cell: ACCUMULATION,
            x,
            v: 0.75,
            moves: TO_THE_SURFACE,
          };
          send(
            opposite,
            { cell: ACCUMULATION, x },
            {
              stops: [down],
              then: { into: SUBSTRATE },
            },
          );
        },
      });
    else hands.keepNeutral(group);
}
