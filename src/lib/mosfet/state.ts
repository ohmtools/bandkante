import type { DeviceState } from "~/lib/device";

export type MosfetCase =
  "subDiode" | "cutoff" | "swapped" | "pinch" | "triode" | "saturation";

export type Surface =
  "accumulation" | "flatband" | "depletion" | "weak" | "threshold" | "strong";

/** Signs of all profiles as shown (pFET mirrored) */
export interface MosfetState extends DeviceState<"mosfet", MosfetCase> {
  /** Under the oxide at the cut */
  surface: { state: Surface; psi: number; n: number; p: number };
  /** Length that is pinched off, cm */
  pinchedOff: number;
  /** At any places along the channel, 0 at the source, 1 at the drain */
  along(place: ArrayLike<number>): {
    U: Float64Array;
    QK: Float64Array;
    psi: Float64Array;
    WL: Float64Array;
    WV: Float64Array;
  };
  /** Down from the oxide at the cut; `depth` in cm holds at least three depletion widths. */
  across: {
    depth: number;
    /** Fermi levels of substrate, channel and gate, eV */
    WF: number;
    WFn: number;
    WFGate: number;
    /** Voltage across the oxide, V */
    Uox: number;
    at(y: ArrayLike<number>): {
      n: Float64Array;
      p: Float64Array;
      WL: Float64Array;
      WV: Float64Array;
    };
  };
}
