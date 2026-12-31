import {
  BookOpen,
  ChartLine,
  Map,
  Sigma,
  SlidersHorizontal,
  TriangleAlert,
} from "@lucide/solid";
import { createMediaQuery } from "@solid-primitives/media";
import { omit, Show } from "solid-js";

import { TimeSlot } from "~/components/bench/time-slot";
import {
  IconButton,
  type IconButtonProps,
} from "~/components/ohmtools/icon-button";
import { buttonVariants } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { Presets } from "./presets";

/** At most 40px: with a large font the last ones would leave a phone. */
const ACTION = "narrow:size-[min(2.5rem,40px)]";

/** The guide leads the focus here, when it opens the measurement. */
export const MEASUREMENT_BUTTON = "open-measurement";
const SETTINGS_BUTTON = "open-settings";

export function HeaderActions() {
  const { panels, dialog } = useApp();
  return (
    <>
      <TimeSlot />
      <Status />
      <Presets class={ACTION} />
      <IconButton
        {...panels.button("measure")}
        id={MEASUREMENT_BUTTON}
        name={text("measurement")}
        variant="ghost"
        class={ACTION}
      >
        <ChartLine />
      </IconButton>
      <IconButton
        {...panels.button("map")}
        name={text("map")}
        variant="ghost"
        class={ACTION}
      >
        <Map />
      </IconButton>
      <NamedButton
        {...panels.button("guide")}
        name={text("guide")}
        class={ACTION}
      >
        <BookOpen />
      </NamedButton>
      <IconButton
        id={SETTINGS_BUTTON}
        name={text("settings")}
        variant="ghost"
        class={ACTION}
        onClick={() => dialog.show()}
      >
        <SlidersHorizontal />
      </IconButton>
    </>
  );
}

/**
 * With its name beside the icon where there is room, else as its tooltip. One element for both: the
 * focus stays on it when the window changes.
 */
function NamedButton(props: Omit<IconButtonProps, "tip" | "variant">) {
  const hasRoom = createMediaQuery("(width >= 90rem)");
  const button = omit(props, "name", "class", "children");
  return (
    <Tooltip disabled={hasRoom() || String(props["aria-expanded"]) === "true"}>
      <TooltipTrigger
        {...button}
        aria-label={props.name}
        class={cn(
          buttonVariants({
            variant: "ghost",
            size: hasRoom() ? "default" : "icon",
          }),
          props.class,
        )}
      >
        {props.children}
        <Show when={hasRoom()}>{props.name}</Show>
      </TooltipTrigger>
      <TooltipContent>{props.name}</TooltipContent>
    </Tooltip>
  );
}

/** Changed constants, and what they do to the results; leads to the one to look at first */
function Status() {
  const { dialog, status } = useApp();
  const isUnreliable = () => status.kind() === "unreliable";
  /** The settings give the focus back to what was used last: to this, or if it has gone with the last change, to their button. */
  function open(note: HTMLElement) {
    document.getElementById(SETTINGS_BUTTON)!.focus();
    note.focus();
    dialog.showConstant(status.constant()!);
  }
  return (
    <Show when={status.kind()}>
      <NamedButton
        name={text(isUnreliable() ? "unreliable" : "constantsChanged")}
        class={[
          ACTION,
          "text-xs",
          isUnreliable()
            ? "text-warning hover:text-warning"
            : "text-muted-foreground",
        ].join(" ")}
        onClick={({ currentTarget }) => open(currentTarget)}
      >
        <Show when={isUnreliable()} fallback={<Sigma />}>
          <TriangleAlert />
        </Show>
      </NamedButton>
    </Show>
  );
}
