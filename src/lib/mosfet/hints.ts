import { channelOf } from "./channel";
import type { MosfetState } from "./state";
import { transistorOf } from "./transistor";

export type Hint =
  | "depletionType"
  | "shortChannel"
  | "bodyEffect"
  | "oxide"
  | "pfet"
  | "tempCross"
  | "interface"
  | "substrate"
  | "quasiFermi";

/** They hold nearly everywhere. */
const LAST_ON_CARD: readonly Hint[] = ["pfet", "interface"];

const currentAt = ({ settings, constants }: MosfetState, T: number) =>
  channelOf(transistorOf({ ...settings, T }, constants), settings).current;

/** How much the current changes per kelvin, relative to itself */
const changeOverT = (state: MosfetState) => {
  const { T } = state.settings;
  const change = currentAt(state, T + 5) - currentAt(state, T - 5);
  return Math.abs(change) / (10 * Math.abs(state.values.Ich!));
};

export function hints(state: MosfetState): readonly Hint[] {
  const { settings, constants } = state;
  const { type, NA, UDS, UBS, cut } = settings;
  const { Uth, a, sigmaD, Eox } = state.values as Record<string, number>;
  const { byChannelDoping } = transistorOf(settings, constants);
  const isForward = ["triode", "saturation", "pinch"].includes(state.case);
  const holds: Record<Hint, boolean> = {
    depletionType: Uth < 0 && Uth + byChannelDoping >= 0,
    shortChannel: sigmaD * Math.abs(UDS) > constants.thDibl,
    bodyEffect: UBS !== 0,
    oxide: Math.abs(Eox) > constants.thEox,
    pfet: type === "pfet",
    tempCross: isForward && changeOverT(state) < constants.thTempCross,
    interface: isForward,
    substrate: NA >= constants.thSubHi || NA <= constants.thSubLo,
    quasiFermi: cut > constants.thCutDrain && UDS > constants.thQuasiU && a > 0,
  };
  return (Object.keys(holds) as Hint[]).filter((hint) => holds[hint]);
}

export function hintsOnCard(state: MosfetState): readonly Hint[] {
  const all = hints(state);
  const isLast = (hint: Hint) => LAST_ON_CARD.includes(hint);
  return [...all.filter((hint) => !isLast(hint)), ...all.filter(isLast)].slice(
    0,
    2,
  );
}
