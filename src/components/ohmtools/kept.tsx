// ohmtools/design: shadcn/src/components/ohmtools/kept.tsx (copied by `ohmtools-design add`, do not edit)
import { Component, useEffectEvent, useState, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { builtAnew, focusedOrHidden } from "@/lib/ohmtools/page-focus";
import { ScrimContext, type Scrim } from "@/lib/ohmtools/scrim";

type Holder = {
  element: () => HTMLElement;
  place: (name: string) => (place: HTMLElement | null) => (() => void) | void;
  beforeMove: () => void;
  afterMove: () => void;
  forget: () => void;
  // For one that cannot scroll there: it is not in the page yet.
  comeBackAt: (scroller: HTMLElement, top: number) => void;
};

export type Keep = Holder & {
  // The name of the `KeptHere` the content stands in or did last.
  at: string;
  shown: boolean;
};

// Each step shows a group's content in another element. Built anew there, it would lose what is
// typed in it: it stands in an element of its own instead, which moves to where `KeptHere` is.
// `hidden`: the group is open, but gone from the screen for a while.
export function useKept(open: boolean, hidden = false): Keep {
  const [at, setAt] = useState("");
  const [state, setState] = useState<"gone" | "here" | "between">("gone");
  if (state === "between" && !open) setState("gone");
  const left = useEffectEvent((moving: boolean) =>
    setState((moving || hidden) && open ? "between" : "gone"),
  );
  const [holder] = useState(() =>
    createHolder({
      entered: (name) => {
        setAt(name);
        setState("here");
      },
      left: (moving) => left(moving),
    }),
  );
  return { at, shown: state !== "gone", ...holder };
}

export function KeptHere({ keep, name = "" }: { keep: Keep; name?: string }) {
  return <div key={name} ref={keep.place(name)} className="contents" />;
}

type KeptProps = {
  keep: Keep;
  // What decides on the element around `KeptHere`: only when it changes, the content outlives that.
  frame: string;
  scrim?: Scrim;
  // `KeptHere` is no portal of the group's, but stands right where the group does.
  inPlace?: boolean;
  children: ReactNode;
};

// A class: only `getSnapshotBeforeUpdate` runs while the old element still has the focus.
export class Kept extends Component<KeptProps> {
  override getSnapshotBeforeUpdate({ frame }: KeptProps) {
    if (frame !== this.props.frame) this.props.keep.beforeMove();
    return null;
  }

  override componentDidUpdate({ keep: before }: KeptProps) {
    const { keep } = this.props;
    keep.afterMove();
    if (before.shown && !keep.shown) keep.forget();
  }

  override render() {
    return this.props.keep.shown && <KeptContent {...this.props} />;
  }
}

// All that bubble in React but `change` and `select`, which it hands on from the content alone.
const BUBBLING =
  "Click AuxClick DoubleClick ContextMenu Wheel Focus Blur MouseDown MouseUp MouseMove MouseOver " +
  "MouseOut PointerDown PointerUp PointerMove PointerOver PointerOut PointerCancel " +
  "GotPointerCapture LostPointerCapture TouchStart TouchMove TouchEnd TouchCancel Drag DragStart " +
  "DragEnd DragEnter DragExit DragLeave DragOver Drop KeyDown KeyUp KeyPress BeforeInput Input " +
  "Submit Reset CompositionStart CompositionUpdate CompositionEnd Copy Cut Paste AnimationStart " +
  "AnimationIteration AnimationEnd TransitionRun TransitionStart TransitionEnd TransitionCancel";

function KeptContent({ keep, scrim, inPlace = false, children }: KeptProps) {
  const element = keep.element();
  // React hands an event on from here and from `KeptHere`: around the group it would count twice.
  const once = (event: SyntheticEvent) => {
    if (!inPlace && element.contains(event.target as Node)) event.isPropagationStopped = () => true;
  };
  return createPortal(
    <div
      className="contents"
      {...Object.fromEntries(BUBBLING.split(" ").map((name) => [`on${name}`, once]))}
    >
      <ScrimContext value={scrim}>{children}</ScrimContext>
    </div>,
    element,
  );
}

type Moves = { entered: (name: string) => void; left: (moving: boolean) => void };

type Selected = readonly [anchor: Node, from: number, focus: Node, to: number];

// A field keeps its own, an element that is edited in place does not.
function selectedIn(edited: HTMLElement | null): Selected | null {
  const { anchorNode, anchorOffset, focusNode, focusOffset } = document.getSelection() ?? {};
  if (!edited?.isContentEditable || !anchorNode || !focusNode) return null;
  return [anchorNode, anchorOffset ?? 0, focusNode, focusOffset ?? 0];
}

type ScrollPlace = readonly [left: number, top: number];

const scrollPlace = (one: HTMLElement): ScrollPlace => [one.scrollLeft, one.scrollTop];

// What a move loses. Each frame has a scroller of its own around the content.
type Lost = {
  name: string;
  content: Node | null;
  focused: HTMLElement | null;
  selected: Selected | null;
  scrolled: readonly (readonly [HTMLElement, ScrollPlace])[];
  around: ScrollPlace | null;
};

function createHolder({ entered, left }: Moves): Holder {
  let own: HTMLElement | undefined;
  let at: { name: string; place: HTMLElement } | undefined;
  let lost: Lost | undefined;
  let moving = false;
  const refs = new Map<string, ReturnType<Holder["place"]>>();
  // Not read as the content moves: the style sheet may have hidden it already.
  const scrolled = new Map<HTMLElement, ScrollPlace>();
  const element = () => {
    if (!own) {
      own = document.createElement("div");
      own.className = "contents";
      own.addEventListener(
        "scroll",
        ({ target }) => scrolled.set(target as HTMLElement, scrollPlace(target as HTMLElement)),
        true,
      );
    }
    return own;
  };
  const enter = (name: string, place: HTMLElement) => {
    const content = element();
    // Strict mode comes here twice, and a second time would lose the scroll position.
    if (content.parentNode !== place) place.append(content);
    at = { name, place };
    if (lost?.name === name && lost.content === content.firstChild) restore(lost, place);
    lost = undefined;
    entered(name);
  };
  const leave = (place: HTMLElement) => {
    if (at && !lost) {
      const { name } = at;
      lost = {
        name,
        content: element().firstChild,
        focused: null,
        selected: null,
        scrolled: [...scrolled],
        around: null,
      };
    }
    at = undefined;
    if (moving) left(true);
    // `Suspense` and `Activity` let go of the place only to hide it: the content stays in it.
    else
      queueMicrotask(() => {
        if (!at && !place.isConnected) left(false);
      });
  };
  return {
    element,
    beforeMove: () => {
      moving = true;
      if (!at) return;
      const content = element();
      const last = focusedOrHidden();
      const focused = content.contains(last) ? last : null;
      const around = scrollerAround(at.place);
      for (const one of scrolled.keys()) if (!content.contains(one)) scrolled.delete(one);
      lost = {
        name: at.name,
        content: content.firstChild,
        focused,
        selected: selectedIn(focused),
        scrolled: [...scrolled],
        around: around && scrollPlace(around),
      };
    },
    afterMove: () => {
      moving = false;
      if (at) lost = undefined;
    },
    forget: () => {
      scrolled.clear();
      lost = undefined;
    },
    comeBackAt: (scroller, top) => {
      scrolled.set(scroller, [0, top]);
      if (lost) lost = { ...lost, scrolled: [...scrolled] };
    },
    place: (name) => {
      const ref =
        refs.get(name) ??
        ((place: HTMLElement | null) => {
          if (!place) return;
          enter(name, place);
          return () => leave(place);
        });
      refs.set(name, ref);
      return ref;
    },
  };
}

function restore({ focused, selected, scrolled, around }: Lost, place: HTMLElement) {
  const scroller = around && scrollerAround(place);
  const all = scroller ? [...scrolled, [scroller, around] as const] : scrolled;
  for (const [one, [left, top]] of all) one.scrollTo({ left, top, behavior: "instant" });
  const refocus = () => {
    const now = focused && builtAnew(focused);
    if (!now || document.activeElement === now) return;
    now.focus({ preventScroll: true });
    if (selected) document.getSelection()?.setBaseAndExtent(...selected);
  };
  refocus();
  // A popup that goes returns the focus in a microtask, one shown anew under this one takes it a
  // frame later.
  queueMicrotask(() => {
    refocus();
    requestAnimationFrame(refocus);
  });
}

function scrollerAround(place: HTMLElement): HTMLElement | null {
  let one = place.parentElement;
  while (one && getComputedStyle(one).display === "contents") one = one.parentElement;
  return one && /auto|scroll/.test(getComputedStyle(one).overflowY) ? one : null;
}
