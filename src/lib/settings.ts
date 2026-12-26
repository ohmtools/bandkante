/** The parameters by their names in links, in the units of the model: cm, s, V, A, eV, K, cm⁻³. */
export interface SettingsOf {
  crystal: {
    material: Material;
    ND: number;
    NA: number;
    length: number;
    tau0: number;
    T: number;
    U: number;
    light: number;
    hnu: number;
    /** Place of the lamp, share of the length */
    lamp: number;
  };
  junction: {
    material: Semiconductor;
    NA: number;
    ND: number;
    Wp: number;
    Wn: number;
    tau0: number;
    metal: boolean;
    T: number;
    U: number;
    light: number;
    hnu: number;
    lamp: number;
  };
  bipolar: {
    type: "npn" | "pnp";
    NE: number;
    WE: number;
    NB: number;
    WB: number;
    NC: number;
    WC: number;
    tau0: number;
    T: number;
    UBE: number;
    UCE: number;
  };
  mosfet: {
    type: "nfet" | "pfet";
    NA: number;
    NK: number;
    dox: number;
    L: number;
    T: number;
    UGS: number;
    UDS: number;
    UBS: number;
    /** Place of the cross-section, share of the channel */
    cut: number;
  };
}

export type Semiconductor = "Si" | "Ge" | "GaAs" | "GaN";
export type Material = Semiconductor | "AlN" | "SiO2";
export type Simulation = keyof SettingsOf;
