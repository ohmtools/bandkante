import { ChevronDown } from "@lucide/solid";
import { createMemo, createSignal, For, onSettled } from "solid-js";

import {
  PopupChoice,
  PopupMenu,
  PopupOption,
} from "~/components/ohmtools/popup-menu";
import { Shadows } from "~/components/shadows/shadows";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import type { State } from "~/lib/device";
import { type Lens, LENSES } from "~/lib/lenses";
import { LENS_NAMES } from "~/lib/names";
import type { TextKey } from "~/lib/texts";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { useSimulation } from "./simulation";
import { Whole } from "./whole";

/** What of the lens is not to scale */
function noteOf(state: State, lens: Lens): TextKey | undefined {
  switch (state.simulation) {
    case "crystal":
      return lens === "bands" && state.settings.U !== 0
        ? "notToScale"
        : undefined;
    case "junction":
      return "rlzStretched";
    case "bipolar": {
      const { isInverse, isExaggerated } = state.shares;
      if (lens === "currents" && isInverse) return "currentsInverse";
      const hasShares = lens === "currents" || lens === "densities";
      return hasShares && isExaggerated ? "sideExaggerated" : "rlzStretched";
    }
    case "mosfet":
      return "notToScale";
  }
}

/** Picks the lens, as tabs or where they have no room as a menu, and freezes shadows for it. */
export function LensRow() {
  const app = useApp();
  const lenses: readonly Lens[] = LENSES[useSimulation()];
  const note = createMemo(() => noteOf(app.numbers(), app.lens()));
  const [isOpen, setOpen] = createSignal(false);
  let row!: HTMLDivElement;
  let tabs!: HTMLDivElement;

  // One of the two comes in place of the other, and gets its focus.
  onSettled(() => {
    const [menu, tab] = ["[aria-haspopup=menu]", "[aria-selected=true]"].map(
      (one) => () => row.querySelector<HTMLElement>(one),
    );
    let wereTabs = tabs.checkVisibility();
    const turns = new ResizeObserver(() => {
      const areTabs = tabs.checkVisibility();
      if (areTabs === wereTabs) return;
      wereTabs = areTabs;
      setOpen(false);
      const [here, gone] = areTabs ? [tab(), menu()] : [menu(), tab()];
      if (gone === document.activeElement) here?.focus();
    });
    turns.observe(tabs);
    return () => turns.disconnect();
  });

  return (
    <div ref={row} class="bench-picker @container/picker">
      <div class="flex items-center justify-end gap-2 @max-[31rem]/picker:flex-wrap">
        <Tabs
          value={app.lens()}
          onValueChange={app.setLens}
          class="hidden min-w-0 @[31rem]/picker:flex"
        >
          <TabsList ref={tabs} aria-label={text("lens")}>
            <For each={lenses}>
              {(lens) => (
                <TabsTrigger value={lens}>{text(LENS_NAMES[lens])}</TabsTrigger>
              )}
            </For>
          </TabsList>
        </Tabs>
        <PopupMenu
          title={text("lens")}
          open={isOpen()}
          onOpenChange={setOpen}
          trigger={(trigger) => (
            <Button
              {...trigger}
              variant="outline"
              size="sm"
              aria-label={`${text("lens")}: ${text(LENS_NAMES[app.lens()])}`}
              class="h-8 @[31rem]/picker:hidden"
            >
              {text(LENS_NAMES[app.lens()])}
              <ChevronDown class="text-muted-foreground" />
            </Button>
          )}
        >
          <PopupChoice
            value={app.lens()}
            onValueChange={(lens) => app.setLens(lens as Lens)}
          >
            <For each={lenses}>
              {(lens) => (
                <PopupOption value={lens}>{text(LENS_NAMES[lens])}</PopupOption>
              )}
            </For>
          </PopupChoice>
        </PopupMenu>
        <Whole class="flex-1 justify-end font-mono text-xs text-muted-foreground">
          {note() && text(note()!)}
        </Whole>
        <Shadows />
      </div>
    </div>
  );
}
