import { For } from "solid-js";

import { Computed, Tex } from "~/components/formula";
import { shownQuantity } from "~/lib/formulas";
import { useApp } from "~/state/app";

import { BENCHES } from "./benches";
import { useSimulation } from "./simulation";

/** What flows, below the lens */
export function Badges() {
  const app = useApp();
  return (
    <div class="bench-badges">
      <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <For each={BENCHES[useSimulation()].badges}>
          {(quantity) => (
            <span class="flex h-6 items-center gap-1.5 rounded-full border border-ring bg-background px-2 font-mono text-[0.6875rem] whitespace-nowrap only:ml-auto compact:px-2.5 compact:text-xs">
              <span aria-hidden="true">
                <Tex tex={shownQuantity(app.numbers(), quantity).tex} />
              </span>
              <Computed quantity={quantity} />
            </span>
          )}
        </For>
      </div>
    </div>
  );
}
