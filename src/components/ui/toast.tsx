// ohmtools/design: solid/src/components/ui/toast.tsx (copied by `ohmtools-design add`, do not edit)
import { createMediaQuery } from "@solid-primitives/media";
import {
  CircleCheck,
  Info,
  LoaderCircle,
  OctagonX,
  TriangleAlert,
  X,
} from "@lucide/solid";
import { Dynamic } from "@solidjs/web";
import * as ToastPrimitive from "@ui-sdk/solid/toast";
import { For, Show, useContext } from "solid-js";
import { Button } from "~/components/ui/button";
import { QUERIES } from "~/lib/ohmtools/steps";
import { centeredToast, toast } from "~/lib/ohmtools/toasts";
import { WordsContext } from "~/lib/ohmtools/words-context";
import { cn } from "~/lib/utils";

const ICONS = {
  default: undefined,
  success: CircleCheck,
  info: Info,
  warning: TriangleAlert,
  error: OctagonX,
  loading: LoaderCircle,
};

const PLACES = [
  {
    toaster: toast,
    side: "bottom",
    align: "end",
    name: "notifications",
    shortcut: "F6",
  },
  {
    toaster: centeredToast.top,
    side: "top",
    align: "center",
    name: "notificationsTop",
    shortcut: null,
  },
  {
    toaster: centeredToast.bottom,
    side: "bottom",
    align: "center",
    name: "notificationsBottom",
    shortcut: null,
  },
] as const;

/** All toasts of the app */
export const Toasters = () => (
  <For each={PLACES}>{(place) => <Toaster {...place} />}</For>
);

/** Shows the toasts of one queue at one place. */
function Toaster(props: (typeof PLACES)[number]) {
  const words = useContext(WordsContext);
  const hover = createMediaQuery(QUERIES.hover);
  const hasKey = (item: ToastPrimitive.ToastData) =>
    hover() &&
    props.shortcut !== null &&
    (item.action !== undefined || item.duration === Infinity);
  return (
    <ToastPrimitive.ToastRegion
      toaster={props.toaster}
      side={props.side}
      align={props.align}
      shortcut={props.shortcut}
      aria-label={words()[props.name]}
      expanded
      // Safari knows no anchors before 26, Firefox none before 147: there it stands as high as a bar with one row.
      // Anchored only with a toast in it: an anchor costs a second layout whenever the page is laid out.
      // `position-anchor` too: else Chromium does not see where a `sticky` bar sticks.
      class="group/toaster fixed h-(--height) w-89 max-w-[calc(100vw-2*var(--margin))] [--height:calc(var(--toast-stack-height)+(var(--toast-count)-1)*0.75rem)] outline-none [--bar:0px] [--margin:1rem] [--taken:max(var(--keyboard-inset,0px),env(safe-area-inset-bottom)-var(--margin),var(--bar))] narrow:not-supports-[top:anchor(--bar_top)]:[--bar:calc(3.5rem+max(1rem,env(safe-area-inset-bottom)))] supports-[top:anchor(--bar_top)]:has-[li]:[--bar:anchor(--bottom-bar_top,0px)] has-[li]:[position-anchor:--bottom-bar] has-[li]:[position-visibility:always] data-[align=center]:inset-x-0 data-[align=center]:mx-auto data-[align=center]:translate-none data-[align=end]:right-[max(var(--margin),env(safe-area-inset-right))] data-[side=bottom]:bottom-[calc(min(var(--taken),100dvh-var(--height)-2*var(--margin))+var(--margin))] data-[side=top]:top-[max(var(--margin),env(safe-area-inset-top))] narrow:w-full compact:[--margin:1.5rem]"
    >
      {(item) => (
        <ToastPrimitive.Toast
          data-surface=""
          class="absolute inset-x-0 flex h-(--toast-height) popup-glass [translate:var(--toast-swipe-x,0px)_calc(var(--y)+var(--toast-swipe-y,0px))] flex-wrap items-center gap-1.5 rounded-lg border border-foreground/30 p-4 text-sm text-popover-foreground transition-[translate,opacity] duration-(--duration-out) ease-move outline-none select-none [--offset:calc(var(--toast-offset)+var(--toast-index)*0.75rem)] group-data-[side=bottom]/toaster:bottom-0 group-data-[side=bottom]/toaster:[--y:calc(-1*var(--offset))] group-data-[side=top]/toaster:top-0 group-data-[side=top]/toaster:[--y:var(--offset)] focus-visible:ring-3 focus-visible:ring-foreground/60 data-ending-style:opacity-0 data-ending-style:duration-200 data-starting-style:opacity-0 group-data-[side=bottom]/toaster:data-starting-style:[--y:100%] group-data-[side=top]/toaster:data-starting-style:[--y:-100%] data-swiping:transition-none"
        >
          <Dynamic
            component={ICONS[item.type]}
            class={cn(
              "size-4 shrink-0",
              item.type === "loading" && "animate-spin",
            )}
          />
          {/* The button goes below where that leaves no room for words. */}
          <div class="min-w-0 flex-1 basis-[min(8rem,100%-1.5rem)]">
            <ToastPrimitive.ToastTitle class="font-medium" />
            <Show when={item.description !== undefined || hasKey(item)}>
              <ToastPrimitive.ToastDescription class="text-xs text-muted-foreground">
                <span>{item.description}</span>
                {/* Tab stays in a modal dialog, and only this text is read out. */}
                <Show when={hasKey(item)}>
                  <span class="sr-only"> ({words().toastKey})</span>
                </Show>
              </ToastPrimitive.ToastDescription>
            </Show>
          </div>
          <ToastPrimitive.ToastAction
            render={(part) => (
              <Button
                {...part}
                size="xs"
                class="relative z-1 ml-auto after:absolute after:-inset-y-2.5 after:right-0 after:-left-2"
              />
            )}
          />
          {item.duration === Infinity && (
            <ToastPrimitive.ToastClose
              aria-label={words().close}
              class="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border border-foreground/30 bg-popover outline-none after:absolute after:-inset-2.5 focus-visible:ring-3 focus-visible:ring-foreground/60"
            >
              <X class="size-3" />
            </ToastPrimitive.ToastClose>
          )}
        </ToastPrimitive.Toast>
      )}
    </ToastPrimitive.ToastRegion>
  );
}
