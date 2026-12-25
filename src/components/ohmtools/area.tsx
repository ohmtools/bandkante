// ohmtools/design: solid/src/components/ohmtools/area.tsx (copied by `ohmtools-design add`, do not edit)
import { Dynamic, type JSX } from "@solidjs/web";
import type { Component } from "solid-js";
import { late } from "~/lib/ohmtools/late";
import { LatePlace } from "./late-place";

const parts = late(() => import("./area-parts"));

export type AreaSection<Key extends string = string> = {
  value: Key;
  icon: Component<{ class?: string }>;
  label: string;
  /** What is set now, shown in the list of the pages */
  note?: JSX.Element;
  /** Runs as the section opens. Each direct child is a group with a line above it. */
  content: () => JSX.Element;
};

export type AreaProps<Key extends string> = {
  open: boolean;
  onClose: () => void;
  /** Where the person is. Without one pages show the list, the dialog its first section. */
  section: Key | undefined;
  /** The person goes to a section or works in the one that is shown; `undefined`: to the list */
  onSectionChange: (section: Key | undefined) => void;
  title: string;
  /** "General" first, "About" last */
  sections: readonly AreaSection<NoInfer<Key>>[];
};

/**
 * The settings of an app: one large dialog on wide screens, elsewhere a page that lists the sections,
 * each a page one level deeper.
 */
export const Area = <Key extends string>(props: AreaProps<Key>) => (
  <LatePlace>
    <Dynamic component={parts()?.LateArea<Key>} {...props} />
  </LatePlace>
);
