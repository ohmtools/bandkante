import type { State } from "~/lib/device";
import { isMirrored } from "~/lib/mirror";
import type { Simulation } from "~/lib/settings";

type Span = readonly [from: number, to: number];

/** Where the wires have to go, in px: the stage has a lane for them at both sides of the device. */
export interface Stage {
  width: number;
  /** From the upper to the lower edge */
  device: Span;
  sources: Span;
  /** Middle of the base over the device, 0 to 1 */
  base: number;
}

const LANE = 16;
/** The outer wires, and inside of the left one that of the base; from the edge of the stage */
const OUTER = 6;
const INNER = 13;

/** What the left source carries, what the right one, and both together */
export type Current = "left" | "right" | "whole";

export interface Wire {
  /** `null`: a wire without current */
  current: Current | null;
  /** From corner to corner, [x, y] */
  way: readonly (readonly [number, number])[];
}

const middle = ([from, to]: Span) => (from + to) / 2;

export function wiresOf(simulation: Simulation, stage: Stage): Wire[] {
  const { width, base } = stage;
  const [top, bottom] = stage.device;
  const [device, sources] = [middle(stage.device), middle(stage.sources)];
  const [left, right] = [LANE, width - LANE];

  if (simulation === "crystal" || simulation === "junction") {
    const half = Math.min(420, right - left) / 2;
    return [
      {
        current: "whole",
        way: [
          [width / 2 - half, sources],
          [OUTER, sources],
          [OUTER, device],
          [left, device],
        ],
      },
      {
        current: "whole",
        way: [
          [right, device],
          [width - OUTER, device],
          [width - OUTER, sources],
          [width / 2 + half, sources],
        ],
      },
    ];
  }

  const source = Math.min(360, (width - 3 * LANE) / 2);
  const node = [width / 2, sources] as const;
  const under = stage.sources[1] + 6;
  const control = left + base * (right - left);
  const wires: Wire[] = [
    {
      current: "whole",
      way: [
        [left, device],
        [OUTER, device],
        [OUTER, under],
        [width / 2, under],
        node,
      ],
    },
    { current: "left", way: [node, [left + source, sources]] },
    { current: "right", way: [node, [right - source, sources]] },
    {
      current: "left",
      way: [
        [left, sources],
        [INNER, sources],
        [INNER, bottom + 12],
        [control, bottom + 12],
        [control, bottom],
      ],
    },
    {
      current: "right",
      way: [
        [right, sources],
        [width - OUTER, sources],
        [width - OUTER, device],
        [right, device],
      ],
    },
  ];
  if (simulation === "mosfet")
    wires.push({
      current: null,
      way: [
        [width / 2, top - 12],
        [width / 2, top + 24],
      ],
    });
  return wires;
}

/** Technical, in the directions in which they flow in an npn and an nFET */
export function currentsIn(state: State): Record<Current, number> {
  if (state.simulation === "crystal" || state.simulation === "junction")
    return { left: 0, right: 0, whole: state.values.j! };
  const { values } = state;
  const [left, right] =
    state.simulation === "bipolar"
      ? [values.jB!, values.jC!]
      : [state.IBS + values.IBD!, values.ID!];
  const sign = isMirrored(state.settings) ? -1 : 1;
  return {
    left: sign * left,
    right: sign * right,
    whole: sign * (left + right),
  };
}

/** Nothing flows. */
const LEAST = 1e-12;

/** Of the dots for a current, px per second in the time of the particles */
export function speedOf(current: number) {
  const size = Math.abs(current);
  if (!(size > LEAST)) return 0;
  return (
    Math.sign(current) * (6 + 14 * Math.min(1, Math.log10(size / LEAST) / 13))
  );
}
