import type { DeviceState } from "~/lib/device";

export type MosfetCase =
  "subDiode" | "cutoff" | "swapped" | "pinch" | "triode" | "saturation";

export type Surface =
  "accumulation" | "flatband" | "depletion" | "weak" | "threshold" | "strong";

type Always =
  | "UT"
  | "Cox"
  | "CoxTotal"
  | "phib300"
  | "gammaBody"
  | "sigmaD"
  | "Ut0"
  | "Uth"
  | "UDSsat"
  | "m"
  | "K"
  | "lambdaM"
  | "Ich"
  | "IBD"
  | "ID"
  | "gm"
  | "Uox"
  | "Eox"
  | "jG";

/** Everything but `values` has the signs that are shown: for a pFET U, ψ and energies turn, n and p swap. */
export interface MosfetState extends DeviceState<"mosfet", MosfetCase> {
  /** Beside them the overdrive: `a`, or `aRev` where source and drain have swapped */
  values: DeviceState<"mosfet", MosfetCase>["values"] &
    Readonly<Record<Always, number>>;
  /** Under the oxide at the cut */
  surface: { state: Surface; psi: number; n: number; p: number };
  /** Length that is pinched off at the drain, cm */
  pinchedOff: number;
  /** Gate voltage per decade of current below the threshold, V */
  swing: number;
  /** Current of the junction between source and substrate, A: into the substrate flows IBS + IBD, out of the source Ich + IBS. */
  IBS: number;
  /** Of 1 µm of width, F; gate to source and drain with their overlap */
  capacitances: { CGS: number; CGD: number; CGB: number; CDB: number };
  /** At any places along the channel, 0 at the source, 1 at the drain */
  along(place: ArrayLike<number>): {
    U: Float64Array;
    /** Of the carriers, positive for both types */
    QK: Float64Array;
    psi: Float64Array;
  };
  /** The band edges at the surface against the source, from inside it (place < 0) to inside the drain (> 1) */
  bandsAlong(place: ArrayLike<number>): { WL: Float64Array; WV: Float64Array };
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
