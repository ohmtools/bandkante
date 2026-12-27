import {
  ChevronDown,
  Gauge,
  Pause,
  Play,
  StepBack,
  StepForward,
} from "@lucide/solid";
import { Show } from "solid-js";

import { IconButton } from "~/components/ohmtools/icon-button";
import { PopupPopover } from "~/components/ohmtools/popup-popover";
import { Button } from "~/components/ui/button";
import { withUnit } from "~/lib/numbers";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { whileHeld } from "./held";
import { createBenchStep } from "./step";
import { Tempo, writtenSlow } from "./tempo";

/** One step back or forward, pause, and how fast time passes */
export function TimeControls() {
  const { clock, tempo } = useApp();
  const place = createBenchStep();
  const slow = () => writtenSlow(tempo.now().slow);
  /** Of the device, while a process runs */
  const time = () =>
    clock.isRunning() ? withUnit(clock.read(), "tau0") : undefined;
  const back = whileHeld(() => clock.step(-1), place);
  const forward = whileHeld(() => clock.step(1), place);
  return (
    <div
      role="group"
      aria-label={text("speed")}
      class="bench-time flex items-center justify-end gap-1 narrow:flex-wrap"
    >
      {/* Before the buttons, which stand at the right: there it moves none of them. */}
      <Show when={time()}>
        {(time) => (
          <span
            aria-hidden="true"
            class="mr-1 hidden font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums min-[90rem]:inline"
          >
            {time()}
          </span>
        )}
      </Show>
      <IconButton name={text("stepBack")} variant="ghost" {...back}>
        <StepBack />
      </IconButton>
      <IconButton
        name={text(clock.isPaused() ? "play" : "pause")}
        variant="ghost"
        onClick={() => clock.toggle()}
      >
        <Show when={clock.isPaused()} fallback={<Pause />}>
          <Play />
        </Show>
      </IconButton>
      <IconButton name={text("stepForward")} variant="ghost" {...forward}>
        <StepForward />
      </IconButton>
      <PopupPopover
        title={text("speed")}
        titleHidden
        align="end"
        class="compact:w-[min(36rem,calc(100vw-2rem))]"
        trigger={(trigger) => (
          <Button
            {...trigger}
            variant="outline"
            size="sm"
            aria-label={[
              `${text("speed")}: ${slow()}`,
              time(),
              clock.isPaused() ? text("paused") : undefined,
            ]
              .filter(Boolean)
              .join(", ")}
            class="h-8 px-2 font-mono text-xs whitespace-nowrap tabular-nums"
          >
            <Gauge class="@max-[22rem]/bar:hidden" />
            <span class="wide:min-w-[8ch] @min-[22rem]/bar:min-w-[8ch]">
              {slow()}
            </span>
            <ChevronDown class="text-muted-foreground @max-[22rem]/bar:hidden" />
          </Button>
        )}
      >
        <Tempo />
      </PopupPopover>
    </div>
  );
}
