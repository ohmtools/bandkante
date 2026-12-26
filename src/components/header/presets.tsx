import { FlaskConical } from "@lucide/solid";
import { For } from "solid-js";

import { Subscripted } from "~/components/formula";
import { IconButton } from "~/components/ohmtools/icon-button";
import {
  PopupChoice,
  PopupMenu,
  PopupOption,
} from "~/components/ohmtools/popup-menu";
import { PRESETS } from "~/lib/presets";
import { useApp } from "~/state/app";
import { inLanguage, text } from "~/state/language";

export function Presets(props: { class: string }) {
  const { presets, simulation } = useApp();
  return (
    <PopupMenu
      title={text("presets")}
      align="end"
      trigger={(trigger) => (
        <IconButton
          {...trigger}
          name={text("presets")}
          variant="ghost"
          class={props.class}
        >
          <FlaskConical />
        </IconButton>
      )}
    >
      <PopupChoice value={presets.present()} onValueChange={presets.apply}>
        <For each={Object.entries(PRESETS[simulation()])}>
          {([key, { name, line }]) => (
            <PopupOption value={key}>
              <span class="block">{inLanguage(name)}</span>
              <span class="block text-xs text-muted-foreground">
                <Subscripted text={inLanguage(line)} />
              </span>
            </PopupOption>
          )}
        </For>
      </PopupChoice>
    </PopupMenu>
  );
}
