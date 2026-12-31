import { ChevronDown } from "@lucide/solid";
import { createMemo, createSignal, For, onSettled } from "solid-js";

import { ChoiceMenu } from "~/components/choice-menu";
import { Shadows } from "~/components/shadows/shadows";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import type { State } from "~/lib/device";
import { type Lens, LENSES } from "~/lib/lenses";
import { LENS_NAMES } from "~/lib/names";
import { canHaveFocus } from "~/lib/ohmtools/controls";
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
      return "notToScale";
    case "bipolar": {
      const { isInverse, isExaggerated } = state.shares;
      if (lens === "currents" && isInverse) return "currentsInverse";
      const hasShares = ["currents", "densities", "minorities"].includes(lens);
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
  /** Where the tabs have room, in German and English, with some px to spare: not every browser sets them equally wide. */
  const [tabsFrom, menuUntil] =
    lenses.length > 4
      ? ["@[37rem]/picker:flex", "@[37rem]/picker:hidden"]
      : ["@[32.5rem]/picker:flex", "@[32.5rem]/picker:hidden"];
  const note = createMemo(() => noteOf(app.numbers(), app.lens()));
  const [isOpen, setOpen] = createSignal(false);
  let row!: HTMLDivElement;
  let tabs!: HTMLDivElement;
  /** Also if the browser has already taken the focus from it, because it is gone */
  let focused: EventTarget | null = null;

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
      if (gone && gone === focused) here?.focus();
    });
    turns.observe(tabs);
    return () => turns.disconnect();
  });

  return (
    <div
      ref={row}
      class="bench-picker @container/picker"
      onFocusIn={({ target }) => (focused = target)}
      onFocusOut={({ target }) => {
        if (canHaveFocus(target)) focused = null;
      }}
    >
      <div class="flex items-center justify-end gap-2 @max-[32.5rem]/picker:flex-wrap">
        <Tabs
          value={app.lens()}
          onValueChange={app.setLens}
          class={`hidden min-w-0 ${tabsFrom}`}
        >
          <TabsList ref={tabs} aria-label={text("lens")}>
            <For each={lenses}>
              {(lens) => (
                <TabsTrigger value={lens}>{text(LENS_NAMES[lens])}</TabsTrigger>
              )}
            </For>
          </TabsList>
        </Tabs>
        <ChoiceMenu
          title={text("lens")}
          options={lenses}
          written={(lens) => text(LENS_NAMES[lens])}
          value={app.lens()}
          onValueChange={app.setLens}
          open={isOpen()}
          onOpenChange={setOpen}
          trigger={(trigger) => (
            <Button
              {...trigger}
              variant="outline"
              size="sm"
              aria-label={`${text("lens")}: ${text(LENS_NAMES[app.lens()])}`}
              class={`h-8 ${menuUntil}`}
            >
              {text(LENS_NAMES[app.lens()])}
              <ChevronDown class="text-muted-foreground" />
            </Button>
          )}
        />
        <Whole class="flex-1 justify-end font-mono text-xs text-muted-foreground">
          {note() && text(note()!)}
        </Whole>
        <Shadows />
      </div>
    </div>
  );
}
