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
import { type ComponentProps, Dynamic } from "@solidjs/web";
import * as ToastPrimitive from "@ui-sdk/solid/toast";
import {
  createEffect,
  createSignal,
  For,
  onSettled,
  Show,
  useContext,
} from "solid-js";
import { Button } from "~/components/ui/button";
import { bottomBar, heightOf } from "~/lib/ohmtools/bottom-bar";
import { QUERIES } from "~/lib/ohmtools/steps";
import { toastsWithRoom } from "~/lib/ohmtools/toast-room";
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
  { toaster: toast, side: "bottom", align: "end", name: "notifications" },
  {
    toaster: centeredToast.top,
    side: "top",
    align: "center",
    name: "notificationsTop",
  },
  {
    toaster: centeredToast.bottom,
    side: "bottom",
    align: "center",
    name: "notificationsBottom",
  },
] as const;

/** All toasts of the app */
export function Toasters() {
  // UI SDK's regions do not know of each other: F6 is for the one with the newest toast, or it leads back.
  const [newest, setNewest] = createSignal<unknown>(undefined, {
    ownedWrite: true,
  });
  const newestIn = ({ toaster }: (typeof PLACES)[number]) =>
    toaster.toasts()[0]?.order ?? 0;
  const look = () => {
    if (document.activeElement?.closest("[data-slot=toast-region]")) return;
    const [first] = PLACES.toSorted((a, b) => newestIn(b) - newestIn(a));
    setNewest(() => first?.toaster);
  };
  // Without a `focusin` after it. The focus has gone only once the event is over.
  const lookIfLost = ({ relatedTarget }: FocusEvent) =>
    relatedTarget ?? queueMicrotask(look);
  onSettled(() => {
    look();
    const stop = PLACES.map(({ toaster }) => toaster.subscribe(look));
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", lookIfLost);
    return () => {
      stop.forEach((one) => one());
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", lookIfLost);
    };
  });
  /** How high the toasts of the corner stand, with the gap above them */
  const [corner, setCorner] = createSignal(0);
  return (
    <For each={PLACES}>
      {({ name, ...place }) => (
        <Toaster
          {...place}
          name={name}
          shortcut={place.toaster === newest() ? "F6" : null}
          onHeight={place.toaster === toast ? setCorner : undefined}
          corner={place.toaster === centeredToast.bottom ? corner() : 0}
        />
      )}
    </For>
  );
}

/** What it needs at its width now: UI SDK writes that as its height, but only later. */
function ownHeight(one: HTMLElement) {
  one.style.height = "auto";
  const height = one.offsetHeight;
  one.style.height = "";
  return height;
}

/** Shows the toasts of one queue at one place: as many as have room, the others after them. */
function Toaster(
  props: Pick<
    ComponentProps<typeof ToastPrimitive.ToastRegion>,
    "side" | "align" | "shortcut"
  > &
    Pick<(typeof PLACES)[number], "toaster" | "name"> & {
      onHeight: ((height: number) => void) | undefined;
      /** What it stands on where the window has no room for both beside each other */
      corner: number;
    },
) {
  const words = useContext(WordsContext);
  const hover = createMediaQuery(QUERIES.hover);
  const hasKey = (item: ToastPrimitive.ToastData) =>
    hover() && (item.action !== undefined || item.duration === Infinity);
  const [maxVisible, setMaxVisible] = createSignal(toastsWithRoom([]));
  let region!: HTMLElement;
  createEffect(
    () => props.corner,
    (corner) => region.style.setProperty("--corner", `${corner}px`),
  );
  // Safari does from 26 on, Firefox from 147 on.
  const knowsAnchors = CSS.supports("top", "anchor(--bar top)");
  onSettled(() => {
    // As large as the place that is left for the stack: above the bar, whatever that is just now
    const room = region.appendChild(document.createElement("div"));
    room.className =
      "invisible fixed inset-x-0 top-[max(var(--margin),env(safe-area-inset-top))] bottom-[calc(var(--taken)+var(--margin))] gap-3";
    /** Also of those that have no room any more */
    const sizes = new Map<
      string | undefined,
      [height: number, width: number]
    >();
    /** In a wider place a toast needs fewer lines: what is not there to be measured is tried by the least it can need. */
    const heightNow = (id: string) => {
      const [height, width] = sizes.get(id) ?? [];
      return height && height * Math.min(1, width! / region.offsetWidth);
    };
    let bar: HTMLElement | undefined;
    const standOnBar = () => {
      if (!region.querySelector("li")) return;
      const now = bottomBar();
      if (now !== bar) {
        if (bar) places.unobserve(bar);
        if (now) places.observe(now);
        bar = now;
      }
      const height = `${now ? heightOf(now) : 0}px`;
      if (region.style.getPropertyValue("--bar") !== height)
        region.style.setProperty("--bar", height);
    };
    // Another region moves by it: within the picture the browser would report a loop.
    const tellHeight = () =>
      requestAnimationFrame(() => {
        const height = region.offsetHeight;
        props.onHeight?.(
          height && height + parseFloat(getComputedStyle(room).rowGap),
        );
      });
    const look = () => {
      if (!knowsAnchors) standOnBar();
      tellHeight();
      for (const one of region.querySelectorAll("li"))
        sizes.set(one.dataset.id, [ownHeight(one), one.offsetWidth]);
      setMaxVisible(
        toastsWithRoom(
          props.toaster.toasts().map(({ id }) => heightNow(id)),
          room.offsetHeight,
          parseFloat(getComputedStyle(room).rowGap),
        ),
      );
    };
    // UI SDK writes the height of the stack there.
    const stack = new MutationObserver(look);
    stack.observe(region, { attributeFilter: ["style"] });
    const places = new ResizeObserver(look);
    places.observe(room);
    const bars = new MutationObserver(standOnBar);
    if (!knowsAnchors)
      bars.observe(document.body, {
        subtree: true,
        childList: true,
        attributeFilter: ["inert", "hidden", "data-popup", "data-page"],
      });
    return () => {
      stack.disconnect();
      places.disconnect();
      bars.disconnect();
    };
  });
  return (
    <ToastPrimitive.ToastRegion
      ref={region}
      toaster={props.toaster}
      side={props.side}
      align={props.align}
      shortcut={props.shortcut}
      maxVisible={maxVisible()}
      aria-label={words()[props.name]}
      expanded
      // Anchored only with a toast in it: an anchor costs a second layout whenever the page is laid out.
      class="group/toaster fixed h-(--height) w-89 max-w-[calc(100vw-2*var(--margin))] [--height:calc(var(--toast-stack-height)+(var(--toast-count)-1)*0.75rem)] outline-none [--bar:0px] [--margin:1rem] [--below:0px] [@media(width<70rem)]:[--below:var(--corner,0px)] [--taken:calc(max(var(--keyboard-inset,0px),env(safe-area-inset-bottom)-var(--margin),var(--bar))+var(--below))] has-[li]:[--bar:anchor(--bottom-bar_top,0px)] data-[align=center]:inset-x-0 data-[align=center]:mx-auto data-[align=center]:translate-none data-[align=end]:right-[max(var(--margin),env(safe-area-inset-right))] data-[side=bottom]:bottom-[calc(min(var(--taken),100dvh-var(--height)-2*var(--margin))+var(--margin))] data-[side=top]:top-[max(var(--margin),env(safe-area-inset-top))] narrow:w-full compact:[--margin:1.5rem]"
    >
      {(item) => (
        <ToastPrimitive.Toast
          data-id={item.id}
          data-surface=""
          class="absolute inset-x-0 flex h-(--toast-height) popup-glass [translate:var(--toast-swipe-x,0px)_calc(var(--y)+var(--toast-swipe-y,0px))] flex-wrap items-center gap-1.5 rounded-lg border border-foreground/30 p-4 text-sm text-popover-foreground transition-[translate,opacity] duration-(--duration-out) ease-move outline-none select-none [--offset:calc(var(--toast-offset)+var(--toast-index)*0.75rem)] group-data-[side=bottom]/toaster:bottom-0 group-data-[side=bottom]/toaster:[--y:calc(-1*var(--offset))] group-data-[side=top]/toaster:top-0 group-data-[side=top]/toaster:[--y:var(--offset)] focus-visible:ring-3 focus-visible:ring-ring/50 data-ending-style:opacity-0 data-ending-style:duration-200 data-starting-style:opacity-0 group-data-[side=bottom]/toaster:data-starting-style:[--y:100%] group-data-[side=top]/toaster:data-starting-style:[--y:-100%] data-swiping:transition-none"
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
              class="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border border-foreground/30 bg-popover outline-none after:absolute after:-inset-2.5 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X class="size-3" />
            </ToastPrimitive.ToastClose>
          )}
        </ToastPrimitive.Toast>
      )}
    </ToastPrimitive.ToastRegion>
  );
}
