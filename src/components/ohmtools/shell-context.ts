// ohmtools/design: solid/src/components/ohmtools/shell-context.ts (copied by `ohmtools-design add`, do not edit)
import {
  type Accessor,
  createContext,
  createMemo,
  createRoot,
  createSignal,
  onCleanup,
} from "solid-js";
import { type Covering, inPlaceOfSheet, topmost } from "~/lib/ohmtools/covers";
// With the shell, so that its listeners come before the app's.
import "~/lib/ohmtools/page-history";
import type { ColumnOptions, PanelColumn } from "~/lib/ohmtools/panel-width";

export type Shell = {
  /** Holds the views and their controls */
  views: Accessor<HTMLElement | undefined>;
  /** Scrolls them where the header is narrower */
  viewsScroller: Accessor<HTMLElement | undefined>;
  /** The content: what moves as another view comes in */
  main: Accessor<HTMLElement | undefined>;
  /** Holds the panels, right of the content */
  aside: Accessor<HTMLElement | undefined>;
  /** Holds what covers the shell: the settings, pages of an app's own */
  covers: Accessor<HTMLElement | undefined>;
  /** What covers the shell and is on top. While there is one, everything else in the shell is `inert`. */
  top: Accessor<Covering | undefined>;
  /** For `Cover`, which covers the shell while `covering` returns something */
  createCover: (covering: Accessor<Covering | undefined>) => {
    /** It came as another sheet went. */
    isInPlaceOfSheet: Accessor<boolean>;
  };
  /** For `Panel`, which is a column beside the content while it is `shown` */
  createColumn: (options: ColumnOptions) => PanelColumn;
};

export const ShellContext = createContext<Shell>();

const [editors, setEditors] = createRoot(() =>
  createSignal<readonly Accessor<boolean>[]>([], { ownedWrite: true }),
);
/** Is an editor open as a drawer or a sheet? It lies in the shell, and its modal dialog makes the rest `inert`. */
export const hasEditor = () => editors().some((isOpen) => isOpen());
/** For `PageEditor`, which also stands without a shell */
export function createEditor(isOpen: Accessor<boolean>) {
  setEditors((others) => [...others, isOpen]);
  onCleanup(() =>
    setEditors((others) => others.filter((one) => one !== isOpen)),
  );
}

type Covers = { now: readonly Covering[]; inPlace: Covering | undefined };

/** The part of a shell that knows what covers it, with the browser's back; `AppShell` calls it once. */
export function createCovers(): Pick<Shell, "top" | "createCover"> {
  const [all, setAll] = createSignal<readonly Accessor<Covering | undefined>[]>(
    [],
    {
      ownedWrite: true,
    },
  );
  const covers = createMemo<Covers>(
    (before = { now: [], inPlace: undefined }) => {
      const now = all().flatMap((covering) => covering() ?? []);
      return { now, inPlace: inPlaceOfSheet(before.now, now) };
    },
  );
  const top = createMemo(() => topmost(covers().now));
  return {
    top,
    createCover: (covering) => {
      setAll((others) => [...others, covering]);
      onCleanup(() =>
        setAll((others) => others.filter((one) => one !== covering)),
      );
      const order = createMemo(() => covering()?.order);
      const inPlace = createMemo(
        () => order() !== undefined && order() === covers().inPlace?.order,
      );
      return { isInPlaceOfSheet: inPlace };
    },
  };
}
