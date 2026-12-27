// ohmtools/design: solid/src/lib/ohmtools/open-state.ts (copied by `ohmtools-design add`, do not edit)
import { createMediaQuery } from "@solid-primitives/media";
import { type Accessor, createSignal, flush } from "solid-js";
import { moveColumns } from "./motion";
import {
  type AreaPlace,
  closedArea,
  fitting,
  inList,
  inSection,
  movesColumns,
  reopened,
  type Room,
  withoutPanel,
  withPanel,
} from "./panel-rules";
import { createUnprinted } from "./printing";
import { currentStep, QUERIES } from "./steps";

export type Change = {
  /** More to change in the same movement */
  also?: () => void;
  /**
   * At once, and no column moves: for a shortcut that focuses what it opens, or while the app starts. A
   * sheet or a page comes in as always, but can be focused already.
   */
  still?: boolean;
};

export type Panels<Key extends string> = {
  /** The open ones, oldest first */
  open: Accessor<readonly Key[]>;
  isOpen: (panel: Key) => boolean;
  show: (panel: Key, change?: Change) => void;
  hide: (panel: Key, change?: Change) => void;
  toggle: (panel: Key, change?: Change) => void;
  hideAll: (change?: Change) => void;
  /** What `<Panel {...panels.panel("groups")}>` takes from here */
  panel: (panel: Key) => {
    readonly open: boolean;
    readonly order: number;
    onClose: () => void;
  };
  /** What the button that toggles a panel takes from here: `<Button {...panels.button("groups")}>` */
  button: (panel: Key) => {
    readonly "aria-pressed": "true" | "false";
    onClick: () => void;
  };
};

/** Which panels are open. Where only one has room, another one replaces it. */
export function createPanels<Key extends string>(
  options: {
    /** Open at first, oldest first. Default none */
    open?: readonly Key[];
    /** At once, side by side, where the window is wide enough for two. Default 1 */
    atMost?: Room;
  } = {},
): Panels<Key> {
  const wideForTwo = createMediaQuery(QUERIES.twoPanels);
  const kept = createUnprinted<Room>(() =>
    options.atMost === 2 && wideForTwo() ? 2 : 1,
  );
  const room = () => kept().value;
  const [open, setOpen] = createSignal<readonly Key[]>((before) =>
    fitting(before ?? options.open ?? [], room()),
  );
  let asked: readonly Key[] = [];
  let waiting = 0;

  const change = (
    next: (now: readonly Key[]) => readonly Key[],
    { also, still }: Change = {},
  ) => {
    const before = waiting > 0 ? asked : open();
    asked = next(before);
    waiting++;
    const apply = () => {
      waiting--;
      setOpen(fitting(asked, room()));
      also?.();
      flush();
    };
    if (!still && movesColumns(currentStep(), before, asked))
      moveColumns(apply);
    else apply();
  };

  const isOpen = (panel: Key) => open().includes(panel);
  const show = (panel: Key, how?: Change) =>
    change((now) => withPanel(now, panel, room()), how);
  const hide = (panel: Key, how?: Change) =>
    change((now) => withoutPanel(now, panel), how);
  const toggle = (panel: Key, how?: Change) =>
    change(
      (now) =>
        now.includes(panel)
          ? withoutPanel(now, panel)
          : withPanel(now, panel, room()),
      how,
    );
  return {
    open,
    isOpen,
    show,
    hide,
    toggle,
    hideAll: (how) => change(() => [], how),
    panel: (panel) => ({
      get open() {
        return isOpen(panel);
      },
      get order() {
        return open().indexOf(panel);
      },
      onClose: () => hide(panel),
    }),
    button: (panel) => ({
      get "aria-pressed"() {
        return isOpen(panel) ? "true" : "false";
      },
      onClick: () => toggle(panel),
    }),
  };
}

export type AreaState<Key extends string> = {
  open: Accessor<boolean>;
  /** Opens it as it was, or leads to a section, also while it is open */
  show: (section?: Key) => void;
  hide: () => void;
  toggle: () => void;
  /** What `<Area {...settings.area}>` takes from here */
  area: {
    readonly open: boolean;
    readonly section: Key | undefined;
    onClose: () => void;
    onSectionChange: (section: Key | undefined) => void;
  };
};

export function createArea<Key extends string>(): AreaState<Key> {
  const [place, setPlace] = createSignal<AreaPlace<Key>>({ open: false });
  const open = () => place().open;
  const hide = () => void setPlace(closedArea);
  return {
    open,
    show: (section) =>
      void setPlace((now) =>
        section === undefined
          ? reopened(now, currentStep())
          : inSection(section),
      ),
    hide,
    toggle: () =>
      void setPlace((now) =>
        now.open ? closedArea(now) : reopened(now, currentStep()),
      ),
    area: {
      get open() {
        return open();
      },
      get section() {
        return place().section;
      },
      onClose: hide,
      onSectionChange: (section) =>
        void setPlace((now) =>
          section === undefined ? inList(now) : inSection(section),
        ),
    },
  };
}
