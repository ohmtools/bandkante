// ohmtools/design: solid/src/components/ohmtools/popup-frame.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import {
  type Accessor,
  createEffect,
  createSignal,
  Errored,
  onSettled,
  Show,
} from "solid-js";
import { cn } from "~/lib/utils";
import type { PopupState } from "./popup-root";

/** What a phone's drawer is pulled by. `hidden`: nothing but its buttons leaves it. */
export const DrawerHandle = (props: { hidden?: boolean }) => (
  <div
    aria-hidden="true"
    class="flex h-3 shrink-0 items-end justify-center compact:hidden"
  >
    <Show when={!props.hidden}>
      <div class="h-1.5 w-25 rounded-full bg-muted forced-colors:border" />
    </Show>
  </div>
);

/**
 * Tells of an open popup whether its place in the app is in the document. Behind a view for errors Solid keeps
 * what it stands for, with all effects held: an open popup would keep that view `inert`.
 */
export function watchPlace(options: {
  isOpen: Accessor<boolean>;
  place: () => Node;
  onChange: (isThere: boolean) => void;
}) {
  createEffect(options.isOpen, (isOpen) => {
    if (!isOpen) return;
    const changes = new MutationObserver(() =>
      options.onChange(options.place().isConnected),
    );
    changes.observe(document.body, { childList: true, subtree: true });
    return () => {
      changes.disconnect();
      options.onChange(true);
    };
  });
}

/** Around UI SDK's content of every popup, which is there only while its place in the app is. */
export function PopupPlace(props: {
  popup: PopupState;
  children: JSX.Element;
}) {
  const place = document.createTextNode("");
  const [isThere, setThere] = createSignal(true, { ownedWrite: true });
  watchPlace({
    isOpen: () => props.popup.opening() !== undefined,
    place: () => place,
    onChange: setThere,
  });
  // Taking away what has failed mends a boundary, so the app's gets the error from here, once.
  let failure: { error: unknown } | undefined;
  const PassOn = () => {
    const passed = failure;
    failure = undefined;
    if (passed) throw passed.error;
    return null;
  };
  return (
    <>
      {place}
      <Show when={isThere()} fallback={<PassOn />}>
        <Errored
          fallback={(error) => {
            failure = { error: error() };
            setThere(false);
            return null;
          }}
        >
          {props.children}
        </Errored>
      </Show>
    </>
  );
}

/**
 * The inside of every popup: a drawer's handle and the one part that scrolls, which carries the app's
 * classes. `list`: its entries have the focus, not it.
 */
export function PopupFrame(props: {
  popup: PopupState;
  list?: boolean;
  onScroll?: ((top: number) => void) | undefined;
  class?: string | undefined;
  children: JSX.Element;
}) {
  onSettled(() => props.popup.attach());
  return (
    <>
      <Show when={!props.popup.page()}>
        <DrawerHandle hidden={!props.popup.leavable()} />
      </Show>
      <div
        data-popup-scroller=""
        tabindex={props.list ? undefined : -1}
        onScroll={(event) => props.onScroll?.(event.currentTarget.scrollTop)}
        class={cn(
          "narrow:p-4 narrow:pb-[max(1rem,env(safe-area-inset-bottom))]",
          props.class,
        )}
      >
        {props.children}
      </div>
    </>
  );
}

/** The heading of a menu's or a list's drawer, whose element has its name already */
export const DrawerTitle = (props: {
  hidden?: boolean | undefined;
  children: string;
}) => (
  <Show when={!props.hidden}>
    <div
      aria-hidden="true"
      class="text-base font-semibold wrap-anywhere compact:hidden"
    >
      {props.children}
    </div>
  </Show>
);

/** The scrolling part of a menu or a list */
export const LIST = "flex flex-col gap-2 compact:gap-0 compact:p-1";
