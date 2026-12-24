// ohmtools/design: shadcn/src/lib/ohmtools/open-state.ts (copied by `ohmtools-design add`, do not edit)
import { useLayoutEffect, useRef, useState } from "react";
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
  // The last state asked for: the one rendered lags behind it within a handler and until a view
  // transition takes its shot.
  const latest = useRef(keys);
  useLayoutEffect(() => {
    latest.current = latest.current.slice(-room);
  }, [room]);
  const asked = () => latest.current.slice(-room);

  // Two columns built at once would stand as the app lists them, not as they were opened: the newer
  // one comes when the older one stands, before the browser paints. The first render has no sidebar.
  const [stood, setStood] = useState<readonly Key[] | null>(null);
  const first = stood === null;
  useLayoutEffect(() => {
    if (room === 2) setStood(first ? [] : keys);
  }, [room, first, keys]);
  const comes = (key: Key) => key === open[0] || (!!stood?.includes(open[0]) && stood[0] !== key);

  const set = (next: readonly Key[], how?: Change) => {
    const open = asked();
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
    if (!same) latest.current = next;
    change(kind, () => !same && setKeys(latest.current), how);
  };
  const show = (key: Key, how?: Change) =>
    set(asked().includes(key) ? asked() : [...asked(), key].slice(-room), how);
  const hide = (key: Key, how?: Change) =>
    set(
      asked().filter((one) => one !== key),
      how,
    );
  return {
    open,
    isOpen: (key) => open.includes(key) && comes(key),
    show,
    hide,
    toggle: (key, how) => (asked().includes(key) ? hide(key, how) : show(key, how)),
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
  const latest = useRef(state);
  const set = (open: boolean, section: string | undefined, how?: Change) => {
    const same = open === latest.current.open && section === latest.current.section;
    const kind = same || currentStep() === "wide" ? null : open ? "forward" : "back";
    if (!same) latest.current = { open, section };
    change(kind, () => !same && setState(latest.current), how);
  };
  // Asked as it opens: the app does not render again when the phone is turned.
  const keepsSection = () => latest.current.open || currentStep() === "wide";
  const show = (how?: Change) =>
    set(true, keepsSection() ? latest.current.section : undefined, how);
  const hide = (how?: Change) => set(false, latest.current.section, how);
  return {
    open: state.open,
    section: state.section,
    onSectionChange: (section) => {
      latest.current = { ...latest.current, section };
      setState(latest.current);
    },
    show,
    showSection: (key, how) => set(true, key, how),
    hide,
    toggle: (how) => (latest.current.open ? hide(how) : show(how)),
  };
}
