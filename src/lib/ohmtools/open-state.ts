// ohmtools/design: shadcn/src/lib/ohmtools/open-state.ts (copied by `ohmtools-design add`, do not edit)
import { useState } from "react";
import { change, type Change } from "@/lib/ohmtools/motion";
import { currentStep, useMedia, useStep, TWO_PANELS_QUERY } from "@/lib/ohmtools/steps";

export type PanelsState<Key extends string> = {
  // Oldest first.
  open: readonly Key[];
  isOpen: (key: Key) => boolean;
  show: (key: Key, how?: Change) => void;
  hide: (key: Key, how?: Change) => void;
  toggle: (key: Key, how?: Change) => void;
  hideAll: (how?: Change) => void;
};

export function usePanels<Key extends string>({
  initial = [],
  max = 1,
}: {
  initial?: readonly Key[];
  max?: 1 | 2;
} = {}): PanelsState<Key> {
  const step = useStep();
  const two = useMedia(TWO_PANELS_QUERY);
  const room = max === 2 && two && step === "wide" ? 2 : 1;
  const [keys, setKeys] = useState<readonly Key[]>(() => initial.slice(-room));
  // Dropped, not only hidden: they stay closed when the window widens again.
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

export type AreaState = {
  open: boolean;
  section: string | undefined;
  // The person has gone to a section, or back to the list.
  onSectionChange?: (key: string | undefined) => void;
  show: (how?: Change) => void;
  showSection: (key: string, how?: Change) => void;
  hide: (how?: Change) => void;
  toggle: (how?: Change) => void;
};

export function useArea(initial = false): AreaState {
  const [state, setState] = useState<{ open: boolean; section?: string }>({ open: initial });
  const set = (open: boolean, section: string | undefined, how?: Change) => {
    const same = open === state.open && section === state.section;
    const kind = same || currentStep() === "wide" ? null : open ? "forward" : "back";
    change(kind, () => setState({ open, section }), how);
  };
  const keepsSection = state.open || currentStep() === "wide";
  const show = (how?: Change) => set(true, keepsSection ? state.section : undefined, how);
  const hide = (how?: Change) => set(false, state.section, how);
  return {
    open: state.open,
    section: state.section,
    onSectionChange: (section) => setState(({ open }) => ({ open, section })),
    show,
    showSection: (key, how) => set(true, key, how),
    hide,
    toggle: (how) => (state.open ? hide(how) : show(how)),
  };
}
