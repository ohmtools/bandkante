// ohmtools/design: solid/src/components/ohmtools/area-parts.tsx (copied by `ohmtools-design add`, do not edit)
import { Dynamic } from "@solidjs/web";
import { ChevronRight, X } from "@lucide/solid";
import {
  createEffect,
  createMemo,
  For,
  Loading,
  Show,
  untrack,
  useContext,
} from "solid-js";
import { Button } from "~/components/ui/button";
import { focusQuietly } from "~/lib/ohmtools/last-used";
import { slideIn } from "~/lib/ohmtools/motion";
import { createOpening } from "~/lib/ohmtools/opening";
import { createStep } from "~/lib/ohmtools/steps";
import { WordsContext } from "~/lib/ohmtools/words-context";
import type { AreaProps } from "./area";
import { Cover } from "./cover";
import { PageHeader } from "./page";

// Without `wide:`: as a device turns, the style sheet knows before the cover does. A moment without a
// height of its own would lose the scroll position.
const DIALOG =
  "h-[min(45rem,100dvh-3rem)] w-[min(62.5rem,100%-3rem-env(safe-area-inset-left)-env(safe-area-inset-right))] overflow-hidden rounded-[10px] short:h-[calc(100dvh-1.5rem)]";

export function LateArea<Key extends string>(props: AreaProps<Key>) {
  const opening = createOpening(() => props.open);
  const words = useContext(WordsContext);
  const step = createStep();
  const isDialog = createMemo(() => step() === "wide");
  const shown = createMemo(
    () =>
      props.sections.find(({ value }) => value === props.section) ??
      (isDialog() ? props.sections[0] : undefined),
  );
  const shownValue = createMemo(() => shown()?.value);
  const pageTitle = () =>
    (isDialog() ? undefined : shown()?.label) ?? props.title;
  const goBack = () =>
    shown() ? props.onSectionChange(undefined) : props.onClose();

  let frame: HTMLElement | undefined;
  const rows = new Map<string | undefined, HTMLElement>();
  let swipedByBrowser = false;
  createEffect(
    () => ({ opening: opening(), section: shownValue(), isDialog: isDialog() }),
    (now, before) => {
      const sameWindow =
        now.opening === before?.opening && now.isDialog === before?.isDialog;
      if (
        !frame ||
        !now.opening ||
        !sameWindow ||
        now.section === before?.section
      )
        return;
      const row = rows.get(now.section ?? before?.section);
      if (!now.isDialog && !swipedByBrowser)
        slideIn(frame, now.section === undefined ? -1 : 1, { distance: 48 });
      swipedByBrowser = false;
      if (now.isDialog || now.section === undefined) focusQuietly(row ?? frame);
      else if (
        !frame.querySelector("[data-section]")?.contains(document.activeElement)
      )
        // It has the section's name.
        focusQuietly(frame.closest<HTMLElement>("[data-cover]")!);
    },
  );

  return (
    <Cover
      opening={opening()}
      as={isDialog() ? "dialog" : "page"}
      title={pageTitle()}
      onClose={() => props.onClose()}
      onBack={
        shown() &&
        ((shownByBrowser) => {
          swipedByBrowser = shownByBrowser;
          props.onSectionChange(undefined);
        })
      }
      firstFocus={() => (isDialog() ? rows.get(shownValue()) : undefined)}
      class={isDialog() ? DIALOG : undefined}
    >
      <div
        ref={(element) => (frame = element)}
        tabindex={-1}
        class="grid h-full min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] outline-none wide:grid-cols-[15rem_minmax(0,1fr)] wide:short:grid-cols-[11.5rem_minmax(0,1fr)]"
      >
        <Show when={!isDialog()}>
          <PageHeader title={pageTitle()} onBack={goBack} />
        </Show>
        <nav
          aria-label={props.title}
          class={[
            "relative row-start-2 overflow-y-auto pb-[env(safe-area-inset-bottom)] [grid-column:1] wide:visible wide:row-span-2 wide:row-start-1 wide:flex wide:flex-col wide:gap-0.5 wide:border-r wide:px-3 wide:py-5 wide:short:px-2 wide:short:py-3",
            { invisible: shown() !== undefined },
          ]}
        >
          <Show when={isDialog()}>
            <h2 class="mb-3.5 px-2.5 pt-1.5 text-base font-semibold">
              {props.title}
            </h2>
          </Show>
          <For each={props.sections} keyed={(section) => section.value}>
            {(section) => (
              <button
                type="button"
                ref={(element) => rows.set(section().value, element)}
                aria-current={
                  isDialog() && shownValue() === section().value
                    ? "page"
                    : undefined
                }
                class="group flex h-14 w-full shrink-0 items-center gap-3 px-4 text-sm font-medium outline-none hover:bg-accent focus-visible:bg-accent contrast-more:focus-visible:inset-ring-2 contrast-more:focus-visible:inset-ring-ring active:bg-accent aria-[current=page]:bg-accent aria-[current=page]:font-semibold compact:px-6 wide:h-9 wide:pointer-coarse:h-11 wide:gap-2 wide:rounded-md wide:px-2.5 wide:focus-visible:ring-[3px] wide:focus-visible:ring-ring/50"
                onClick={() => props.onSectionChange(section().value)}
              >
                <Dynamic
                  component={section().icon}
                  class="size-5 shrink-0 text-muted-foreground wide:size-4"
                />
                <span class="flex h-full min-w-0 flex-1 items-center gap-2 border-b text-left group-last:border-b-0 wide:border-b-0">
                  <span class="truncate">{section().label}</span>
                  <span class="min-w-0 flex-1 truncate text-end text-xs font-normal text-muted-foreground empty:hidden wide:hidden">
                    {section().note}
                  </span>
                  <ChevronRight class="ms-auto size-4 shrink-0 text-muted-foreground wide:hidden" />
                </span>
              </button>
            )}
          </For>
        </nav>
        <Show when={isDialog()}>
          <div class="row-start-1 flex items-center justify-between gap-2 pt-5 pr-4 pl-6 [grid-column:2]">
            <h3 class="truncate text-base font-semibold">{shown()?.label}</h3>
            <Button
              variant="ghost"
              size="icon"
              aria-label={words().close}
              onClick={() => props.onClose()}
            >
              <X />
            </Button>
          </div>
        </Show>
        <Show when={shownValue()} keyed>
          {(value) => {
            // Once per opening: sections written in place are new ones with each new note.
            const content = untrack(() => shown()?.content);
            return (
              <div
                data-section
                data-surface=""
                class="relative row-start-2 overflow-y-auto *:not-first:border-t px-4 pb-[env(safe-area-inset-bottom)] [grid-column:1] compact:px-6 wide:pb-0 wide:[grid-column:2] wide:short:px-5"
                onFocusIn={() => workIn(value)}
                onPointerDown={() => workIn(value)}
              >
                <Loading>{content?.()}</Loading>
              </div>
            );
          }}
        </Show>
      </div>
    </Cover>
  );

  function workIn(section: Key) {
    if (isDialog() && props.section === undefined)
      props.onSectionChange(section);
  }
}
