import { createMemo, createSignal } from "solid-js";

import { Choice } from "~/components/measurement/choice";
import { EffectCard } from "~/components/measurement/effect-card";
import { axesOf, PAIRS } from "~/lib/map/axes";
import type { Simulation } from "~/lib/settings";
import { withoutSubscripts } from "~/lib/subscripts";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { EffectsMap } from "./map";

/** Which of the `PAIRS`, until the page is loaded anew */
const [chosen, setChosen] = createSignal<
  Readonly<Partial<Record<Simulation, string>>>
>({});

/** Panel "Landkarte der Effekte" */
export default function MapPanel() {
  const app = useApp();
  const pair = () => chosen()[app.simulation()] ?? "0";
  const options = createMemo(() =>
    PAIRS[app.simulation()].map((pair, i) => {
      const [x, y] = axesOf(
        app.simulation(),
        pair,
        app.settings(),
        app.constants.all(),
      );
      return {
        value: String(i),
        text: text("mapPair", { x: x.symbol, y: y.symbol }),
      };
    }),
  );
  return (
    <div class="flex flex-col gap-3 pb-4">
      <div class="flex items-center gap-2">
        <span aria-hidden="true" class="text-xs text-muted-foreground">
          {text("mapAxesTitle")}
        </span>
        <Choice
          title={text("mapAxesTitle")}
          name={`${text("mapAxesTitle")}: ${withoutSubscripts(options()[Number(pair())].text)}`}
          options={options()}
          value={pair()}
          onValueChange={(pair) =>
            setChosen((all) => ({ ...all, [app.simulation()]: pair }))
          }
          variant="outline"
        />
      </div>
      <EffectsMap pair={PAIRS[app.simulation()][Number(pair())]} />
      <EffectCard label={text("youAreHere")} />
    </div>
  );
}
