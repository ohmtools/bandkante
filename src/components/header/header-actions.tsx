import {
  BookOpen,
  ChartLine,
  Map,
  Sigma,
  SlidersHorizontal,
  TriangleAlert,
} from "@lucide/solid";
import { Show } from "solid-js";

import { IconButton } from "~/components/ohmtools/icon-button";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { Presets } from "./presets";

/** At most 40px: with a large font the last ones would leave a phone. */
const ACTION = "narrow:size-[min(2.5rem,40px)]";
/** Its name beside the icon, where there is room */
const NAMED = "min-[90rem]:w-auto min-[90rem]:gap-1.5 min-[90rem]:px-2.5";
const NAME = "hidden min-[90rem]:inline";

/** The guide leads the focus here, when it opens the measurement. */
export const MEASUREMENT_BUTTON = "open-measurement";

export function HeaderActions() {
  const { panels, dialog } = useApp();
  return (
    <>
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
      <IconButton
        {...panels.button("guide")}
        name={text("guide")}
        variant="ghost"
        class={[ACTION, NAMED].join(" ")}
      >
        <BookOpen />
        <span class={NAME}>{text("guide")}</span>
      </IconButton>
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

/** Changed constants, and what they do to the results; leads to the one to look at first */
function Status() {
  const { dialog, status } = useApp();
  return (
    <Show when={status.kind()}>
      {(kind) => {
        const isUnreliable = () => kind() === "unreliable";
        return (
          <IconButton
            name={text(isUnreliable() ? "unreliable" : "constantsChanged")}
            variant="ghost"
            class={[
              ACTION,
              NAMED,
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
            <span class={NAME}>
              {text(isUnreliable() ? "unreliable" : "constantsChanged")}
            </span>
          </IconButton>
        );
      }}
    </Show>
  );
}
