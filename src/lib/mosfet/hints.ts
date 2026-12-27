import { holding, onCard } from "~/lib/hints";

import { channelOf } from "./channel";
import type { MosfetState } from "./state";
import { transistorOf } from "./transistor";

const currentAt = ({ settings, constants }: MosfetState, T: number) =>
  channelOf(transistorOf({ ...settings, T }, constants), settings).current;

/** How much the current changes per kelvin, relative to itself */
const changeOverT = (state: MosfetState) => {
  const { T } = state.settings;
  const change = currentAt(state, T + 5) - currentAt(state, T - 5);
  return Math.abs(change) / (10 * Math.abs(state.values.Ich));
};

export function hints(state: MosfetState) {
  const { settings, constants } = state;
  const { type, NA, UDS, UBS, cut } = settings;
  const { Uth, a = 0, sigmaD, Eox } = state.values;
  const { byChannelDoping } = transistorOf(settings, constants);
  const isForward = ["triode", "saturation", "pinch"].includes(state.case);
  return holding({
    depletionType: Uth < 0 && Uth + byChannelDoping >= 0,
    shortChannel: sigmaD * Math.abs(UDS) > constants.thDibl,
    bodyEffect: UBS !== 0,
    oxide: Math.abs(Eox) > constants.thEox,
    pfet: type === "pfet",
    tempCross: isForward && changeOverT(state) < constants.thTempCross,
    interface: isForward,
    substrate: NA >= constants.thSubHi || NA <= constants.thSubLo,
    quasiFermi: cut > constants.thCutDrain && UDS > constants.thQuasiU && a > 0,
  });
}

export const hintsOnCard = (state: MosfetState) =>
  onCard(hints(state), ["pfet", "interface"]);
