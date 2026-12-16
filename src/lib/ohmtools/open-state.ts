// ohmtools/design: shadcn/src/lib/ohmtools/open-state.ts (copied by `ohmtools-design add`, do not edit)
import { useState } from "react";
import { change, type Change } from "@/lib/ohmtools/motion";
import { currentStep, useMedia, useStep, TWO_PANELS_QUERY } from "@/lib/ohmtools/steps";

// The open state of the element groups that open and close beside or over
// the content, `Panel` and `Area`, moved the design's way. Apart from the
// components, so that an app can hold the state in its first load and load
// what the groups show later.

// Open state for an app's panels, moved the design's way: on wide screens
// the sidebar slides in from the right, on phones the page comes in from the
// right and goes back to it; a compact sheet moves on its own. One panel at a
// time, the one opened last: opening another replaces it. With `max: 2`, on
// wide screens with room for two (`TWO_PANELS_QUERY`, from 100rem) up to two
// stand side by side, the newer one on the right, and opening a third closes
// the one opened first. When the window narrows, the panel opened last stays
// and the others close; they do not come back when it widens again.
export type PanelsState<Key extends string> = {
  // The open panels, the one opened first first.
  open: readonly Key[];
  isOpen: (key: Key) => boolean;
  show: (key: Key, how?: Change) => void;
  hide: (key: Key, how?: Change) => void;
  toggle: (key: Key, how?: Change) => void;
  // Closes every open panel.
  hideAll: (how?: Change) => void;
};

export function usePanels<Key extends string>({
  initial = [],
  max = 1,
}: {
  // The panels open at first, the one opened first first.
  initial?: readonly Key[];
  // How many may stand side by side where there is room for them.
  max?: 1 | 2;
} = {}): PanelsState<Key> {
  const step = useStep();
  const two = useMedia(TWO_PANELS_QUERY);
  const room = max === 2 && two && step === "wide" ? 2 : 1;
  const [keys, setKeys] = useState<readonly Key[]>(() => initial.slice(-room));
  // Adjusted while rendering: what the narrower window closed stays closed.
  if (keys.length > room) setKeys(keys.slice(-room));
  const open = keys.slice(-room);

  const set = (next: readonly Key[], how?: Change) => {
    const same = next.length === open.length && next.every((key, i) => key === open[i]);
    const now = currentStep();
    const kind = same
      ? null
      : now === "wide"
        ? "panel"
        : now === "narrow"
          ? next.length > 0
            ? "forward"
            : "back"
          : null;
    change(
      kind,
      () => {
        if (!same) setKeys(next);
      },
      how,
    );
  };
  const isOpen = (key: Key) => open.includes(key);
  const show = (key: Key, how?: Change) =>
    set(isOpen(key) ? open : [...open, key].slice(-room), how);
  const hide = (key: Key, how?: Change) =>
    set(
      open.filter((one) => one !== key),
      how,
    );
  return {
    open,
    isOpen,
    show,
    hide,
    toggle: (key, how) => (isOpen(key) ? hide(key, how) : show(key, how)),
    hideAll: (how) => set([], how),
  };
}

// Open state for an area: its pages on phones and compact screens come in
// from the right and go back to it; on wide screens it is a dialog, which
// moves on its own. `showSection(key)` opens it at one section (a "Constants
// changed" chip opening the constants): the dialog with that section
// selected, on phones and compact screens that section's page, whose back
// arrow leads to the list of sections. `show()` opens it as it was.
export type AreaState = {
  open: boolean;
  // The section `showSection` asked for, if any.
  section: string | undefined;
  show: (how?: Change) => void;
  showSection: (key: string, how?: Change) => void;
  hide: (how?: Change) => void;
  toggle: (how?: Change) => void;
};

export function useArea(initial = false): AreaState {
  const [state, setState] = useState<{ open: boolean; section?: string }>({ open: initial });
  const set = (open: boolean, section: string | undefined, how?: Change) => {
    const kind = open === state.open || currentStep() === "wide" ? null : open ? "forward" : "back";
    change(kind, () => setState({ open, section }), how);
  };
  const show = (how?: Change) => set(true, undefined, how);
  const hide = (how?: Change) => set(false, state.section, how);
  return {
    open: state.open,
    section: state.section,
    show,
    showSection: (key, how) => set(true, key, how),
    hide,
    toggle: (how) => (state.open ? hide(how) : show(how)),
  };
}
