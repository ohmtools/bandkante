import type { Mark } from "~/lib/device";

import type { MosfetState } from "./state";
import { type Transistor, transistorOf, type Voltages } from "./transistor";

/** U_DS where the channel is pinched off at the drain; with DIBL the threshold falls on the way there. */
export function pinchOff(
  { threshold, sigma }: Transistor,
  { UGS, UBS }: Omit<Voltages, "UDS">,
): number | undefined {
  const UDS = (UGS - threshold(UBS, 0)) / (1 - sigma);
  return sigma < 1 && UDS > 0 ? UDS : undefined;
}

export function marks({
  settings,
  constants,
  values,
}: MosfetState): readonly Mark<"mosfet">[] {
  const overdrive = values.a ?? values.aRev!;
  const UDS = pinchOff(transistorOf(settings, constants), settings);
  return [
    { parameter: "UGS", name: "threshold", value: settings.UGS - overdrive },
    ...(UDS === undefined
      ? []
      : [{ parameter: "UDS", name: "pinch", value: UDS } as const]),
  ];
}
