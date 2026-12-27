import type { Mark } from "~/lib/device";

import type { MosfetState } from "./state";
import { type Transistor, transistorOf, type Voltages } from "./transistor";

/** U_GS where the channel opens at the end that conducts, whatever U_GS is now */
function opening({ threshold }: Transistor, { UDS, UBS }: Voltages): number {
  const reversed = Math.max(0, -UDS);
  return threshold(UBS + reversed, Math.abs(UDS)) - reversed;
}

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
}: MosfetState): readonly Mark<"mosfet">[] {
  const fet = transistorOf(settings, constants);
  const UDS = pinchOff(fet, settings);
  return [
    { parameter: "UGS", name: "threshold", value: opening(fet, settings) },
    ...(UDS === undefined
      ? []
      : [{ parameter: "UDS", name: "pinch", value: UDS } as const]),
  ];
}
