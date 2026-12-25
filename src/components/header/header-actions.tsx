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
import { Button } from "~/components/ui/button";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { Presets } from "./presets";

/** At most 40px: with a large font the last ones would leave a phone. */
const ACTION = "narrow:size-[min(2.5rem,40px)]";

/** The guide leads the focus here, when it opens the measurement. */
export const MEASUREMENT_BUTTON = "open-measurement";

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
        variant="ghost"
        class={ACTION}
      >
        <BookOpen />
      </NamedButton>
      <IconButton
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

/** With its name beside the icon where there is room, else as its tooltip */
function NamedButton(props: IconButtonProps) {
  const hasRoom = createMediaQuery("(width >= 90rem)");
  const button = omit(props, "name", "children");
  return (
    <Show when={hasRoom()} fallback={<IconButton {...props} />}>
      <Button {...button}>
        {props.children}
        {props.name}
      </Button>
    </Show>
  );
}

/** Changed constants, and what they do to the results; leads to the one to look at first */
function Status() {
  const { dialog, status } = useApp();
  const isUnreliable = () => status.kind() === "unreliable";
  return (
    <Show when={status.kind()}>
      <NamedButton
        name={text(isUnreliable() ? "unreliable" : "constantsChanged")}
        variant="ghost"
        class={[
          ACTION,
          "text-xs",
          isUnreliable()
            ? "text-warning hover:text-warning"
            : "text-muted-foreground",
        ].join(" ")}
        onClick={() => dialog.showConstant(status.constant()!)}
      >
        <Show when={isUnreliable()} fallback={<Sigma />}>
          <TriangleAlert />
        </Show>
      </NamedButton>
    </Show>
  );
}
