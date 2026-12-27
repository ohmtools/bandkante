// ohmtools/design: solid/src/components/ohmtools/page.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import { ChevronLeft } from "@lucide/solid";
import { createEffect, createMemo, Loading, Show, useContext } from "solid-js";
import { Button } from "~/components/ui/button";
import { createOpening } from "~/lib/ohmtools/opening";
import { WordsContext } from "~/lib/ohmtools/words-context";
import { Cover } from "./cover";

/** A page an app builds itself: it covers the whole shell on every step it is open. */
export function Page(props: {
  open: boolean;
  title: string;
  /** What the arrow, Esc and the browser's back do; `onBack` goes first */
  onClose: () => void;
  /** Given while the page shows a view one level deeper, with a title of its own: leaves that view */
  onBack?: (() => void) | undefined;
  subtitle?: string | undefined;
  /** Icon buttons at the right of the header */
  actions?: JSX.Element;
  children: JSX.Element;
}) {
  const opening = createOpening(() => props.open);
  return (
    <Cover
      opening={opening()}
      as="page"
      title={props.title}
      onClose={() => props.onClose()}
      onBack={props.onBack && (() => props.onBack?.())}
    >
      <PageHeader
        title={props.title}
        subtitle={props.subtitle}
        onBack={() => (props.onBack ?? props.onClose)()}
        actions={props.actions}
      />
      <PageContent title={props.title} inSubView={props.onBack !== undefined}>
        {props.children}
      </PageContent>
    </Cover>
  );
}

/** The header of a page and of a panel */
export function PageHeader(props: {
  title: string;
  subtitle?: string | undefined;
  /** No arrow without it */
  onBack?: (() => void) | undefined;
  /** Icon buttons at the right */
  actions?: JSX.Element;
}) {
  const words = useContext(WordsContext);
  return (
    <div class="flex h-14 shrink-0 items-center gap-2 px-4 compact:px-6">
      <Show when={props.onBack}>
        <Button
          variant="ghost"
          size="icon"
          aria-label={words().back}
          class="-ml-2"
          onClick={() => props.onBack?.()}
        >
          <ChevronLeft class="size-5" />
        </Button>
      </Show>
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-base leading-6 font-semibold">
          {props.title}
        </h2>
        <Show when={props.subtitle}>
          {/* No `p`: whoever sets distances between paragraphs would push the title out. */}
          <div class="truncate text-xs text-muted-foreground">
            {props.subtitle}
          </div>
        </Show>
      </div>
      <div class="-mr-2 flex items-center gap-2 empty:hidden">
        {props.actions}
      </div>
    </div>
  );
}

type Main = { of: string | undefined; top: number };

/** What scrolls in a page and in a panel, and has the focus if a view takes the focused control along */
export function PageContent(props: {
  title: string;
  /** What is shown in turn: each begins at its beginning, as a sub view does. */
  of?: string;
  inSubView: boolean;
  children: JSX.Element;
}) {
  let element: HTMLDivElement | undefined;
  const isSub = createMemo(() => props.inSubView);
  // A memo runs before the document changes: the view that goes is still there to be asked.
  const main = createMemo<Main>((before) => {
    const [of, isSubNow] = [props.of, isSub()];
    if (!before || before.of !== of) return { of, top: 0 };
    return isSubNow ? { of, top: element?.scrollTop ?? 0 } : before;
  });
  createEffect(
    () => ({ isSub: isSub(), main: main() }),
    ({ isSub, main }, before) => {
      if (
        element &&
        before &&
        (isSub !== before.isSub || main.of !== before.main.of)
      )
        element.scrollTop = isSub ? 0 : main.top;
    },
  );
  return (
    <div
      ref={element}
      data-surface={props.inSubView ? "" : undefined}
      data-cover-scroller=""
      // `-mt-2 pt-2`: else the scroller cuts off what is drawn beyond the first control, such as its focus ring.
      // Going into a view inside gives it the focus: it says where one is.
      role="group"
      aria-label={props.title}
      tabindex={-1}
      class="relative -mt-2 flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none compact:px-6"
    >
      <Loading>{props.children}</Loading>
    </div>
  );
}
