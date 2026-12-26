import { ChevronDown, Ghost } from "@lucide/solid";
import { For, lazy } from "solid-js";

import { IconButton } from "~/components/ohmtools/icon-button";
import { PopupPopover } from "~/components/ohmtools/popup-popover";
import { buttonVariants } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { untilLoaded } from "~/lib/ohmtools/late";
import { cn } from "~/lib/utils";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { Dot } from "./dot";

const ShadowList = lazy(() => untilLoaded(() => import("./shadow-list")));

/** Freezes the settings, and opens the list of what is frozen. Its word shows where the container "picker" has room. */
export function Shadows() {
  const { shadows } = useApp();
  return (
    <div class="flex shrink-0">
      <Tooltip>
        {/* Not the design's `Button`: greyed out it still takes a press, and says why. */}
        <TooltipTrigger
          aria-label={text("shadow")}
          aria-disabled={shadows.refusal() ? "true" : undefined}
          onClick={shadows.freeze}
          class={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "h-8 rounded-r-none focus-visible:z-10",
          )}
        >
          <Ghost />
          <span class="hidden @[31rem]/picker:inline">{text("shadow")}</span>
        </TooltipTrigger>
        <TooltipContent>
          {text(shadows.refusal() ?? "shadowTip")}
        </TooltipContent>
      </Tooltip>
      <PopupPopover
        title={text("shadowList")}
        titleHidden
        align="end"
        class="compact:w-96"
        trigger={(trigger) => (
          <IconButton
            {...trigger}
            name={text("shadowList")}
            variant="outline"
            class="h-8 w-auto gap-1 rounded-l-none border-l-0 px-1.5 focus-visible:z-10"
          >
            <span class="flex">
              <For each={shadows.list().slice(0, 3)}>
                {(shadow) => (
                  <Dot
                    colour={shadow.color}
                    class="-ml-1 size-2.5 ring-1 ring-background first:ml-0"
                  />
                )}
              </For>
            </span>
            <ChevronDown class="text-muted-foreground" />
          </IconButton>
        )}
      >
        <ShadowList />
      </PopupPopover>
    </div>
  );
}
