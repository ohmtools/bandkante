// ohmtools/design: solid/src/lib/ohmtools/level.ts (copied by `ohmtools-design add`, do not edit)
import { type Accessor, createEffect, createMemo } from "solid-js";
import type { Opening } from "./opening";
import { type Level as HistoryLevel, openLevel } from "./page-history";

export type Level = Omit<HistoryLevel, "order"> & { opening: Opening };

const isSame = (one: Level | undefined, other: Level | undefined) =>
  one?.opening.order === other?.opening.order &&
  one?.layer === other?.layer &&
  one?.isPage === other?.isPage;

export function createLevel(level: Accessor<Level | undefined>): void {
  createEffect(createMemo(level, { equals: isSame }), (now) => {
    if (!now) return undefined;
    const { layer, isPage, opening } = now;
    const back = (shownByBrowser: boolean) =>
      level()?.back(shownByBrowser) ?? false;
    return openLevel({ layer, isPage, order: opening.order, back });
  });
}
