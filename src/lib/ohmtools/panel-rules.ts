// ohmtools/design: solid/src/lib/ohmtools/panel-rules.ts (copied by `ohmtools-design add`, do not edit)
import type { Step } from "./steps";

/** How many panels stand side by side at most */
export type Room = 1 | 2;

export const fitting = <Key>(open: readonly Key[], room: Room) =>
  open.length > room ? open.slice(-room) : open;

export const withPanel = <Key>(open: readonly Key[], panel: Key, room: Room) =>
  open.includes(panel) ? open : fitting([...open, panel], room);

export const withoutPanel = <Key>(open: readonly Key[], panel: Key) =>
  open.includes(panel) ? open.filter((one) => one !== panel) : open;

export const movesColumns = <Key>(
  step: Step,
  before: readonly Key[],
  after: readonly Key[],
) =>
  step === "wide" &&
  (before.length !== after.length ||
    before.some((panel, i) => panel !== after[i]));

export type AreaPlace<Section> = {
  readonly open: boolean;
  /** Where the person went or worked. Without one pages show the list, the dialog its first section. */
  readonly section?: Section | undefined;
  /** The section the person was in last since the app was loaded */
  readonly seen?: Section | undefined;
};

export const reopened = <Section>(
  { seen }: AreaPlace<Section>,
  step: Step,
): AreaPlace<Section> => ({
  open: true,
  section: step === "wide" ? seen : undefined,
  seen,
});

export const inSection = <Section>(section: Section): AreaPlace<Section> => ({
  open: true,
  section,
  seen: section,
});

export const inList = <Section>({
  open,
  seen,
}: AreaPlace<Section>): AreaPlace<Section> => ({
  open,
  seen,
});

export const closedArea = <Section>(
  place: AreaPlace<Section>,
): AreaPlace<Section> => ({
  ...place,
  open: false,
});

/** A column beside the content, in px. `asks` is the width the person gave it, within its bounds. */
export type Column = { readonly min: number; readonly asks: number };

/** `sized` is the column the person made wider or narrower last: it has its width before the other. */
type Beside = {
  other?: Column | undefined;
  sized?: Column | undefined;
  room: number;
};

export function shownWidth(
  column: Column,
  { other, sized, room }: Beside,
): number {
  const together = column.asks + (other?.asks ?? 0);
  const share =
    !other || together <= room || sized === column
      ? column.asks
      : sized === other
        ? room - other.asks
        : (room * column.asks) / together;
  return Math.floor(
    Math.max(column.min, Math.min(share, room - (other?.min ?? 0))),
  );
}

export function sizedTo(
  width: number,
  { min, max }: { min: number; max: number },
  { other, room }: Omit<Beside, "sized">,
): number {
  return Math.floor(
    Math.max(min, Math.min(Math.round(width), max, room - (other?.min ?? 0))),
  );
}

type Key = Pick<
  KeyboardEvent,
  "key" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey"
>;

/** A column stands at the right of the content: it grows to the left. */
export function widthByKey(
  { key, shiftKey, altKey, ctrlKey, metaKey }: Key,
  { width, min, max }: { width: number; min: number; max: number },
): number | undefined {
  if (altKey || ctrlKey || metaKey) return undefined;
  const step = shiftKey ? 64 : 16;
  return new Map([
    ["ArrowLeft", width + step],
    ["ArrowRight", width - step],
    ["Home", min],
    ["End", max],
  ]).get(key);
}

export function storedWidth(text: string): number | undefined {
  return /^\d+$/.test(text) ? Number(text) : undefined;
}
