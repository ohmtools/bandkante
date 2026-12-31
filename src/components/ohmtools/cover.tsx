// ohmtools/design: solid/src/components/ohmtools/cover.tsx (copied by `ohmtools-design add`, do not edit)
import { createEventListener } from "@solid-primitives/event-listener";
import { type JSX, Portal } from "@solidjs/web";
import {
  createEffect,
  createMemo,
  createSignal,
  flush,
  Show,
  useContext,
} from "solid-js";
import { controlsIn, opensKeyboard } from "~/lib/ohmtools/controls";
import { goesBack } from "~/lib/ohmtools/escape";
import {
  focusIsLost,
  focusQuietly,
  lastUsedIn,
  pressedButtons,
  takesFocus,
  topmost,
} from "~/lib/ohmtools/last-used";
import { createLevel } from "~/lib/ohmtools/level";
import type { Opening } from "~/lib/ohmtools/opening";
import { cn } from "~/lib/utils";
import { ShellContext } from "./shell-context";

export type CoverProps = {
  /** From `createOpening`: shown as long as there is one, and while it moves out */
  opening: Opening | undefined;
  /**
   * Role, look, movement and how it is left. A `column` is an ordinary part of the shell beside the
   * content, all others cover the shell. It may change while open.
   */
  as: "column" | "sheet" | "page" | "dialog";
  /** The accessible name. The heading is the content's. */
  title: string;
  /** The browser's back, Esc, a press beside a sheet or a dialog */
  onClose: (shownByBrowser: boolean) => void;
  /** Given while a view one level deeper is shown: on a page back and Esc run this instead */
  onBack?: ((shownByBrowser: boolean) => void) | undefined;
  /** What takes the focus, asked when it does. Default: a page itself, else the first control */
  firstFocus?: (() => HTMLElement | undefined) | undefined;
  /** Where in the shell it stands. Panels say `aside`. */
  host?: "aside" | "covers";
  /** With its borders, in CSS */
  width?: string | undefined;
  /**
   * No size by `wide:` or `compact:`: as a device turns they apply before `as` changes, and what scrolls
   * in it loses its position.
   */
  class?: string | undefined;
  children: JSX.Element;
};

/** A region beside the content or over the shell: one element, whatever it turns into */
export function Cover(props: CoverProps) {
  const shell = useContext(ShellContext);
  const [gone, setGone] = createSignal<Opening>();
  const shown = createMemo<Opening | undefined>(
    (before) => props.opening ?? (before === gone() ? undefined : before),
  );
  const covering = createMemo(() =>
    props.as === "column" ? undefined : props.opening,
  );
  const isPage = () => props.as === "page";
  let shownByBrowser = false;

  const place = shell.createCover(() =>
    props.opening && props.as !== "column"
      ? { order: props.opening.order, as: props.as }
      : undefined,
  );

  createLevel(() => {
    const opening = covering();
    return (
      opening && {
        layer: "cover",
        isPage: isPage(),
        opening,
        back: (shown) => {
          shownByBrowser = shown;
          props.onClose(shown);
          flush();
          shownByBrowser = false;
          return covering() === undefined;
        },
      }
    );
  });
  createLevel(() => {
    const opening = covering();
    return opening && isPage() && props.onBack
      ? {
          layer: "view",
          isPage: true,
          opening,
          back: (shown) => {
            props.onBack?.(shown);
            flush();
            return covering() === undefined || props.onBack === undefined;
          },
        }
      : undefined;
  });

  return (
    <Show when={props.host === "aside" ? shell.aside() : shell.covers()}>
      {(host) => (
        <Portal mount={host()}>
          <Show when={shown()}>
            {(opening) => (
              <Region
                {...props}
                shown={opening()}
                isInPlace={place.isInPlaceOfSheet()}
                leavesAtOnce={() => shownByBrowser}
                onGone={setGone}
              />
            )}
          </Show>
        </Portal>
      )}
    </Show>
  );
}

const LOOK = {
  column: "relative",
  page: "absolute inset-0 flex flex-col bg-background pt-(--safe-top) pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] starting:[translate:48px] data-closing:[translate:48px]",
  sheet:
    "absolute inset-y-0 right-0 flex flex-col rounded-l-[10px] border-l border-foreground/30 pt-(--safe-top) pr-[env(safe-area-inset-right)] popup-glass starting:[translate:40px] data-closing:[translate:40px]",
  dialog:
    "absolute inset-0 m-auto h-fit w-fit rounded-[10px] ring-1 ring-foreground/30 popup-glass forced-colors:border",
};
const FADES =
  "duration-(--duration-in) ease-move data-closing:duration-(--duration-out) data-still:transition-none starting:opacity-0 data-closing:opacity-0";
const QUICKLY = "duration-200 data-closing:duration-200";

/** What `Cover` shows from its opening until it has moved out */
function Region(
  props: CoverProps & {
    shown: Opening;
    /** It stands where another sheet stood, without movement. */
    isInPlace: boolean;
    leavesAtOnce: () => boolean;
    onGone: (opening: Opening) => void;
  },
) {
  const shell = useContext(ShellContext);
  let element!: HTMLDivElement;
  const covered = createMemo(() => {
    const top = shell.top();
    return top !== undefined && top.order !== props.shown.order;
  });
  const look = () => (props.as === "column" ? undefined : props.as);

  const isOnTop = createMemo(
    () => props.opening !== undefined && look() !== undefined && !covered(),
  );
  let shownAs: CoverProps["as"] | undefined;
  createEffect(
    () => ({ isOnTop: isOnTop(), as: props.as }),
    ({ isOnTop, as }, before) => {
      if (!isOnTop) return;
      const isTurned = shownAs !== undefined && shownAs !== as;
      shownAs = as;
      if (before?.isOnTop) return;
      // Later than what gives the focus back and what focuses itself.
      queueMicrotask(() => {
        if (topmost() !== element) return;
        if (focusIsLost() || !element.contains(document.activeElement))
          focusQuietly(lastUsedIn(element) ?? firstFocus());
        // In its new form what was used last may be out of sight.
        if (isTurned)
          document.activeElement?.scrollIntoView({ block: "nearest" });
      });
    },
  );
  const firstFocus = () =>
    props.firstFocus?.() ??
    (props.as === "page"
      ? element
      : (controlsIn(element).find((one) => !opensKeyboard(one)) ?? element));

  let wasOnTop = true;
  // Before a popup over it hears of the press and closes: one press leaves one thing.
  createEventListener(
    () => (look() ? window : undefined),
    "pointerdown",
    () => (wasOnTop = topmost() === element),
    { capture: true },
  );

  // After a popup's own listener, which is the document's.
  createEventListener(
    () => (props.opening && look() ? window : undefined),
    "keydown",
    (event) => {
      if (!goesBack(event, element)) return;
      event.preventDefault();
      const leave = (props.as === "page" && props.onBack) || props.onClose;
      leave(false);
    },
  );

  createEffect(
    () => ({
      left: props.opening ? undefined : props.shown,
      covers: look() !== undefined,
      covered: covered(),
      // Read before the change reaches the document.
      pressed: props.opening ? [] : pressedButtons(),
    }),
    ({ left, covers, covered, pressed }, before) => {
      if (!left) return;
      const isNew = left !== before?.left;
      if (
        isNew &&
        (element.contains(document.activeElement) || (covers && focusIsLost()))
      ) {
        const wasPressed = (one: HTMLElement) =>
          one.ariaPressed === "false" && takesFocus(one);
        const next = lastUsedIn(
          topmost(),
          left.opener() ?? pressed.find(wasPressed),
        );
        if (next) focusQuietly(next);
      }
      const moving =
        covers && !covered && !props.leavesAtOnce()
          ? element.getAnimations()
          : [];
      if (moving.length === 0) props.onGone(left);
      else
        void Promise.allSettled(moving.map(({ finished }) => finished)).then(
          () => props.onGone(left),
        );
    },
  );

  const closing = () => (props.opening ? undefined : "");
  const still = () => (props.isInPlace ? "" : undefined);
  // For `ohmtools.css`: with one name for two the browser would stretch the picture of one to the width of both.
  const name = () => `column-${props.shown.order}`;
  const stacked = () => ({ "z-index": look() && String(props.shown.order) });

  return (
    <>
      <Show when={props.as === "sheet" || props.as === "dialog"}>
        <div
          data-surface=""
          inert={covered() || !props.opening}
          data-closing={closing()}
          data-still={still()}
          class={cn(
            "absolute inset-0 bg-black/40 transition-opacity dark:bg-black/70",
            FADES,
            props.as === "dialog" && QUICKLY,
          )}
          style={stacked()}
          onClick={() => wasOnTop && props.onClose(false)}
        />
      </Show>
      <div
        ref={element}
        data-surface=""
        data-cover={props.as}
        role={
          props.as === "sheet" || props.as === "dialog" ? "dialog" : "region"
        }
        aria-label={props.title}
        tabindex={-1}
        inert={covered() || !props.opening}
        data-closing={closing()}
        data-still={still()}
        class={cn(
          "outline-none",
          look() && ["transition-[translate,opacity,scale]", FADES],
          props.as === "dialog" && [
            QUICKLY,
            "starting:scale-95 data-closing:scale-95",
          ],
          LOOK[props.as],
          props.class,
        )}
        style={{ ...stacked(), width: props.width, "--column": name() }}
      >
        {props.children}
      </div>
    </>
  );
}
