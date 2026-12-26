import { createMemo, For } from "solid-js";

import { Computed } from "~/components/formula";
import { rowsOf } from "~/lib/crystal/read-off";
import type { Device, State } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import { shownQuantity } from "~/lib/formulas";
import { isMirrored } from "~/lib/mirror";
import { writtenShare } from "~/lib/numbers";
import { noteOf } from "~/lib/particles";
import type { Quantity } from "~/lib/quantities";
import type { Simulation } from "~/lib/settings";
import { EFFECTS } from "~/lib/texts/effects";
import { useApp } from "~/state/app";
import { inLanguage, language, text } from "~/state/language";

import { ChartCard, CurrentCard } from "./chart-card";
import { EffectCard, Hint } from "./effect-card";

/** The values below, each with its formula */
function quantitiesOf(state: State): readonly Quantity[] {
  switch (state.simulation) {
    case "crystal":
      return rowsOf(state);
    case "junction":
      return ["UD", "barrier", "Emax"];
    case "bipolar":
      return ["B", "gamma", "alphaT"];
    case "mosfet":
      return ["Uth", "UDSsat", "gm", "jG"];
  }
}

/** The picture of the base draws at least one of 20 that recombine, and all that arrive. */
function noteOn(state: State) {
  const note = state.simulation === "bipolar" && noteOf(state);
  if (!note) return;
  const areHoles = isMirrored(state.settings);
  const share = writtenShare(note.share, language());
  return note.kind === "drawn"
    ? text("recombinedShown", {
        shown: text("oneIn", { n: 20 }),
        carriers: text(areHoles ? "holesDative" : "electronsDative"),
        real: share,
      })
    : text("arriveShown", {
        share,
        carriers: text(areHoles ? "holesWord" : "electronsWord"),
      });
}

/** Panel "Messung": the device in curves, words and numbers */
export default function Measurement() {
  const app = useApp();
  const hints = createMemo(() => {
    const state = app.steady();
    const device = DEVICES[state.simulation] as Device<Simulation>;
    return device
      .hintsOnCard(state)
      .map((hint) => EFFECTS[state.simulation][hint]);
  });
  return (
    <div class="flex flex-col gap-2 pb-4">
      <ChartCard />
      <CurrentCard />
      <EffectCard note={noteOn(app.steady())}>
        <For each={hints()}>{(hint) => <Hint effect={hint} />}</For>
      </EffectCard>
      <dl class="divide-y px-1 text-sm">
        <For each={quantitiesOf(app.numbers())}>
          {(quantity) => (
            <div class="flex min-h-10 flex-wrap items-center justify-between gap-x-3 py-1.5">
              <dt>{inLanguage(shownQuantity(app.numbers(), quantity).name)}</dt>
              <dd class="ml-auto">
                <Computed quantity={quantity} />
              </dd>
            </div>
          )}
        </For>
      </dl>
    </div>
  );
}
