// ohmtools/design: solid/src/components/ohmtools/popup-root.ts (copied by `ohmtools-design add`, do not edit)
import { bindViewport } from "@ui-sdk/core";
import {
  type Accessor,
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  flush,
  onCleanup,
} from "solid-js";
import { createGathered } from "~/lib/ohmtools/gathered";
import { focusHome, topmost } from "~/lib/ohmtools/last-used";
import { createLevel } from "~/lib/ohmtools/level";
import { createOpening, type Opening } from "~/lib/ohmtools/opening";
import { createStep } from "~/lib/ohmtools/steps";
import { swipeAway } from "~/lib/ohmtools/swipe";
import { coverRest } from "./popup-drawer";
import { type FirstFocus, firstFocus, keepFocusInSight } from "./popup-focus";

export type PopupOptions = {
  /** Where it is from compact on: at its trigger, in the middle of the window or at its right edge */
  place: "anchored" | "centred" | "side";
  open: Accessor<boolean>;
  /** A wish: the popup stays as it is if `open` does not follow at once. */
  onOpenChange: (open: boolean, event?: Event) => void;
  /** `false`: only its own buttons leave it. */
  leavable?: Accessor<boolean>;
  /** On phones a page of its own instead of a drawer */
  page?: Accessor<boolean>;
  /** What it hangs on, scrolled into sight as the window changes */
  anchor?: Accessor<Element | undefined>;
};

/** What UI SDK says about a change */
type Change = { reason: string; event?: Event | undefined; cancel: () => void };

/** The press that has left a popup. It leaves no second one, neither one beside both nor a held Esc. */
let spent: Event | undefined;
const isSpent = (event: Event | undefined) =>
  event !== undefined &&
  (event === spent || (event instanceof KeyboardEvent && event.repeat));

type Shown = {
  order: number;
  place: PopupOptions["place"];
  /** Does it fill the window? */
  isPage: boolean;
};
/** One for all, as the browser's top layer is */
const [popups, addPopup] = createRoot(() => createGathered<Shown>());

/** What lies under an open popup, also while that moves out: something dark or only what hangs at a trigger */
function createUnder(popup: Accessor<Shown | undefined>) {
  addPopup(popup);
  return createMemo<"dark" | "anchored" | undefined>((before) => {
    const own = popup();
    if (!own) return before;
    const under = popups().filter(({ order }) => order < own.order);
    // A page darkens nothing, and what does lies under it.
    const page = Math.max(
      0,
      ...under.filter(({ isPage }) => isPage).map(({ order }) => order),
    );
    const places = under
      .filter(({ order }) => order > page)
      .map(({ place }) => place);
    if (places.length === 0) return undefined;
    return places.every((place) => place === "anchored") ? "anchored" : "dark";
  });
}

/** What every popup does: spread `root` and `content` on UI SDK's parts and put a `PopupFrame` in. */
export function createPopup(options: PopupOptions) {
  const step = createStep();
  const narrow = createMemo(() => step() === "narrow");
  const leavable = () => options.leavable?.() ?? true;
  const page = () => options.page?.() ?? false;
  const isPage = () => page() && narrow();
  const opening = createOpening(options.open);
  const lastOpening = createMemo<Opening | undefined>(
    (before) => opening() ?? before,
  );
  const shown = createMemo<Shown | undefined>(() => {
    const now = opening();
    return now && { order: now.order, place: options.place, isPage: isPage() };
  });
  const under = createUnder(shown);
  const isOnTop = () => {
    const own = shown();
    return !!own && popups().every(({ order }) => order <= own.order);
  };

  /** What the app does as it closes may take the popup away, too. */
  let isGone = false;
  onCleanup(() => (isGone = true));

  /** Asks to close; `true` if it is closed then */
  const leave = (event?: Event) => {
    if (options.open() && leavable() && !isSpent(event)) {
      options.onOpenChange(false, event);
      flush();
      if (!options.open()) spent = event;
    }
    return !options.open();
  };

  const onOpenChange = (open: boolean, { reason, event, cancel }: Change) => {
    // The dialog it is declared in closes: it goes along, and nobody has left it.
    if (reason === "parent-close") return;
    if (reason === "focus-out") {
      // An effect may have moved the focus, and there is no `flush` in one: `open` follows later.
      cancel();
      if (leavable()) options.onOpenChange(false, event);
      return;
    }
    if (open) {
      options.onOpenChange(true, event);
      flush();
    } else leave(event);
    if (isGone || options.open() !== open) cancel();
  };

  let surface: HTMLElement | undefined;
  /** What a phone's camera takes at its sides: UI SDK knows one distance to all edges. */
  const [camera, setCamera] = createSignal(0);
  createLevel(() => {
    const now = opening();
    return (
      now && {
        layer: "popup",
        isPage: isPage(),
        opening: now,
        back: (shownByBrowser) => {
          if (surface && shownByBrowser) surface.dataset.still = "";
          const left = leave();
          if (!left) delete surface?.dataset.still;
          return left;
        },
      }
    );
  });

  createEffect(opening, (now) => {
    if (!now) return;
    // An editor's element stays, with the way the last opening went out.
    delete surface?.dataset.still;
    surface?.style.removeProperty("--sheet-exit");
  });

  const watchFocus = keepFocusInSight({
    surface: () => surface,
    isOpen: options.open,
    narrow,
    anchor: options.anchor,
  });
  if (options.place === "anchored")
    coverRest(
      () => surface,
      () => narrow() && isOnTop(),
    );

  return {
    opening,
    narrow,
    page,
    leavable,
    leave,
    /** Its element, while that is there */
    surface: () => surface,
    firstFocus: (options: Omit<FirstFocus, "narrow"> = {}) =>
      surface && firstFocus(surface, { ...options, narrow: narrow() }),
    /** Unless something in it has it */
    takeFocus() {
      if (!surface?.contains(document.activeElement))
        surface?.focus({ preventScroll: true });
    },
    root: {
      // In its place a covered part of the shell would make it `inert`.
      container: document.body,
      get open() {
        return options.open();
      },
      onOpenChange,
      get dismissible() {
        return leavable();
      },
    },
    content: {
      ref: (element: HTMLElement) => {
        surface = element;
        watchFocus(element);
      },
      "data-popup": options.place,
      get "data-page"() {
        return page() ? "" : undefined;
      },
      get collisionPadding() {
        return options.place === "anchored" ? Math.max(8, camera()) : undefined;
      },
      get "data-over"() {
        return under();
      },
      finalFocus: () => focusHome(topmost(), lastOpening()?.opener()),
    },
    /** For the time the content is there */
    attach() {
      if (!surface) return undefined;
      swipeAway(surface, {
        may: () => narrow() && !page() && leavable(),
        leave,
      });
      // A dialog's part does this itself.
      return options.place === "anchored"
        ? bindViewport(surface, {
            onChange: ({ safeArea: { left, right } }) =>
              setCamera(Math.max(left, right)),
          })
        : undefined;
    },
  };
}

export type PopupState = ReturnType<typeof createPopup>;
