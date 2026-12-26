import { Show } from "solid-js";

import { Button } from "~/components/ui/button";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import {
  BackAndNext,
  Body,
  Count,
  createShowChart,
  Moving,
  Title,
  Warning,
} from "./parts";

/** The guide as a sidebar; `guide-card.tsx` stands in the bench where there is none. */
export default function Guide() {
  const { guide } = useApp();
  const showChart = createShowChart();
  return (
    <div class="flex flex-col gap-3 pb-4">
      <Warning />
      <div class="flex items-center justify-between gap-2">
        <Count />
        <div class="flex gap-2">
          <BackAndNext />
        </div>
      </div>
      <Moving>
        <div class="flex flex-col gap-2">
          <div class="text-base">
            <Title />
          </div>
          <Body atomsHeight={150} />
        </div>
      </Moving>
      <div class="flex flex-wrap gap-2 print:hidden">
        <Button variant="outline" onClick={guide.apply}>
          {text("guideApply")}
        </Button>
        <Show when={guide.offersChart()}>
          <Button variant="outline" onClick={showChart}>
            {text("guideShowChart")}
          </Button>
        </Show>
      </div>
    </div>
  );
}
