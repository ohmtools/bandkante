import { createMemo, createSignal } from "solid-js";

import { Choice } from "~/components/measurement/choice";
import { EffectCard } from "~/components/measurement/effect-card";
import { axesOf, pairsOf } from "~/lib/map/axes";
import type { Simulation } from "~/lib/settings";
import { withoutSubscripts } from "~/lib/subscripts";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { EffectsMap } from "./map";

/** Which of the pairs, until the page is loaded anew */
const [chosen, setChosen] = createSignal<
  Readonly<Partial<Record<Simulation, string>>>
>({});

/** Panel "Landkarte der Effekte" */
export default function MapPanel() {
  const app = useApp();
  const pairs = createMemo(() => pairsOf(app.simulation(), app.settings()));
  const pair = createMemo(
    () =>
      pairs().find((pair) => String(pair) === chosen()[app.simulation()]) ??
      pairs()[0],
  );
  const options = createMemo(() =>
    pairs().map((pair) => {
      const [x, y] = axesOf(
        app.simulation(),
        pair,
        app.settings(),
        app.constants.all(),
      );
      return {
        value: String(pair),
        text: text("mapPair", { x: x.symbol, y: y.symbol }),
      };
    }),
  );
  return (
    <div class="flex flex-col gap-3 pb-4">
      <div class="flex flex-wrap items-center gap-x-2">
        <span aria-hidden="true" class="text-xs text-muted-foreground">
          {text("mapAxesTitle")}
        </span>
        <Choice
          title={text("mapAxesTitle")}
          name={`${text("mapAxesTitle")}: ${withoutSubscripts(options().find(({ value }) => value === String(pair()))!.text)}`}
          options={options()}
          value={String(pair())}
          onValueChange={(pair) =>
            setChosen((all) => ({ ...all, [app.simulation()]: pair }))
          }
          variant="outline"
        />
      </div>
      <EffectsMap pair={pair()} />
      <EffectCard label={text("youAreHere")} />
    </div>
  );
}
