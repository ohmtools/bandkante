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
import { controlAt } from "~/lib/ohmtools/controls";
import {
  focusQuietly,
  homeIn,
  lastInput,
  topmost,
} from "~/lib/ohmtools/last-used";
import { createLevel } from "~/lib/ohmtools/level";
import { createOpening, type Opening } from "~/lib/ohmtools/opening";
import { createStep, currentStep } from "~/lib/ohmtools/steps";
import { swipeAway } from "~/lib/ohmtools/swipe";
import { type FirstFocus, firstFocus } from "./popup-focus";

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
  /** What it hangs on, scrolled into sight when a phone is turned */
  anchor?: Accessor<Element | undefined>;
};

/** What UI SDK says about a change */
type Change = { reason: string; event?: Event | undefined; cancel: () => void };

/** The press that has left a popup. It leaves no second one, neither one beside both nor a held Esc. */
let spent: Event | undefined;
const isSpent = (event: Event | undefined) =>
  event !== undefined &&
  (event === spent || (event instanceof KeyboardEvent && event.repeat));

/**
 * A phone's drawer comes under a mouse that still holds the button it opened from. UI SDK would take the release
 * for one on the entry there, as after drawing the mouse onto it: over the button it counts only as on the popup.
 */
let pressed: Element | undefined;
window.addEventListener(
  "pointerdown",
  ({ target }) => (pressed = controlAt(target)),
  true,
);
window.addEventListener(
  "pointerup",
  (event) => {
    const opener = pressed;
    pressed = undefined;
    const button = opener?.getBoundingClientRect();
    const target = event.target as Element;
    const popup = target.closest("[data-popup]");
    if (!button || !popup || popup === target || popup.contains(opener!))
      return;
    const { clientX: x, clientY: y } = event;
    const isOver =
      x >= button.left &&
      x <= button.right &&
      y >= button.top &&
      y <= button.bottom;
    if (!isOver) return;
    event.stopImmediatePropagation();
    popup.dispatchEvent(new PointerEvent("pointerup", event));
  },
  true,
);

type Shown = {
  order: number;
  place: PopupOptions["place"];
  /** Does it fill the window? */
  isPage: boolean;
};
/** One for all, as the browser's top layer is */
const [popups, setPopups] = createRoot(() =>
  createSignal<readonly Accessor<Shown | undefined>[]>([], {
    ownedWrite: true,
  }),
);

/** What lies under an open popup, also while that moves out: something dark or only what hangs at a trigger */
function createUnder(popup: Accessor<Shown | undefined>) {
  setPopups((others) => [...others, popup]);
  onCleanup(() => setPopups((others) => others.filter((one) => one !== popup)));
  return createMemo<"dark" | "anchored" | undefined>((before) => {
    const own = popup();
    if (!own) return before;
    const under = popups()
      .flatMap((other) => other() ?? [])
      .filter(({ order }) => order < own.order);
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

/** As UI SDK itself: what speaks up goes on doing so. */
const SPEAKS =
  "[data-slot=toast-region], [aria-live], [role=status], [role=alert], [role=log], output";

/** Makes all but `one` and what speaks `inert`; the returned function ends it. */
function makeRestInert(one: Element) {
  const rest = (within: Element): Element[] =>
    [...within.children].flatMap((other) => {
      if (other === one || other.matches(SPEAKS)) return [];
      const holdsOne = other.contains(one) || other.querySelector(SPEAKS);
      return holdsOne ? rest(other) : [other];
    });
  const changed = rest(document.body).filter(
    (other) => !other.hasAttribute("inert"),
  );
  for (const other of changed) other.toggleAttribute("inert", true);
  return () => {
    for (const other of changed) other.removeAttribute("inert");
  };
}

function isInSight(one: Element) {
  const { left, top, width, height } = one.getBoundingClientRect();
  return one.contains(
    document.elementFromPoint(left + width / 2, top + height / 2),
  );
}

/** What every popup does: spread `root` and `content` on UI SDK's parts and put a `PopupFrame` in. */
export function createPopup(options: PopupOptions) {
  const step = createStep();
  const narrow = createMemo(() => step() === "narrow");
  const leavable = () => options.leavable?.() ?? true;
  const page = () => options.page?.() ?? false;
  const opening = createOpening(options.open);
  const lastOpening = createMemo<Opening | undefined>(
    (before) => opening() ?? before,
  );
  const shown = createMemo<Shown | undefined>(() => {
    const now = opening();
    return (
      now && {
        order: now.order,
        place: options.place,
        isPage: page() && narrow(),
      }
    );
  });
  const under = createUnder(shown);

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

  const leaveWithFocus = (event?: Event) => {
    if (leavable()) options.onOpenChange(false, event);
  };

  const onOpenChange = (open: boolean, { reason, event, cancel }: Change) => {
    // The dialog it is declared in closes: it goes along, and nobody has left it.
    if (reason === "parent-close") return;
    if (reason === "focus-out") {
      // An effect may have moved the focus, and there is no `flush` in one: `open` follows later.
      cancel();
      leaveWithFocus(event);
      return;
    }
    if (open) {
      options.onOpenChange(true, event);
      flush();
    } else leave(event);
    if (isGone || options.open() !== open) cancel();
  };

  let surface: HTMLElement | undefined;
  /** Has somebody scrolled away from what has the focus? */
  let isFocusLeft = false;
  const lookForFocus = () => {
    // Turning the phone scrolls, too, and a drawer that comes in is still out of the window.
    if ((currentStep() === "narrow") !== narrow()) return;
    if (surface?.getAnimations().length) return;
    const focused = document.activeElement;
    isFocusLeft = !!focused && !isInSight(focused);
  };
  /** What a phone's camera takes at its sides: UI SDK knows one distance to all edges. */
  const [camera, setCamera] = createSignal(0);
  createLevel(() => {
    const now = opening();
    return (
      now && {
        layer: "popup",
        isPage: page() && narrow(),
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

  createEffect(
    () => ({
      narrow: narrow(),
      isOpen: options.open(),
      anchor: options.open() ? options.anchor?.() : undefined,
    }),
    ({ narrow, isOpen, anchor }, before) => {
      if (!before || before.narrow === narrow || !isOpen) return;
      if (!narrow) anchor?.scrollIntoView({ block: "nearest" });
      if (isFocusLeft) return;
      // An anchored popup gets its height with the next picture.
      const showFocused = () => {
        const focused = document.activeElement;
        if (surface !== focused && surface?.contains(focused))
          focused?.scrollIntoView({ block: "nearest" });
      };
      showFocused();
      requestAnimationFrame(() => requestAnimationFrame(showFocused));
    },
  );

  // UI SDK decides at the opening what a popover or a drawer needs, and the phone may be turned later.
  let openedNarrow: boolean | undefined;
  createEffect(
    () => ({
      isOpen: opening() !== undefined,
      narrow: narrow(),
      isTop: !popups().some(
        (other) => (other()?.order ?? 0) > (shown()?.order ?? 0),
      ),
    }),
    ({ isOpen, narrow, isTop }) => {
      openedNarrow = isOpen ? (openedNarrow ?? narrow) : undefined;
      if (options.place !== "anchored" || !isOpen || !isTop) return undefined;
      if (openedNarrow === narrow || !surface) return undefined;
      if (narrow) return makeRestInert(surface);
      const follow = (event: FocusEvent) => {
        if (
          lastInput() === "keyboard" &&
          !surface?.contains(event.target as Node)
        )
          leaveWithFocus(event);
      };
      document.addEventListener("focusin", follow);
      return () => document.removeEventListener("focusin", follow);
    },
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
        // `scroll` does not bubble.
        element.addEventListener("scroll", lookForFocus, true);
        element.addEventListener("focusin", () => (isFocusLeft = false));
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
      finalFocus: () => {
        const next = homeIn(topmost(), lastOpening()?.opener());
        if (next) focusQuietly(next);
        return next;
      },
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
