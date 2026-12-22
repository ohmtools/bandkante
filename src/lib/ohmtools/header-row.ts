// ohmtools/design: shadcn/src/lib/ohmtools/header-row.ts (copied by `ohmtools-design add`, do not edit)

// Three 16px gaps and the 1px divider, less the 8px the actions reach into the padding.
const BETWEEN = 41;
// On short screens the views scroll in what is left of the row, down to about one tab.
const LEAST_VIEWS = 64;

export function fitsOneRow({
  room,
  brand,
  views,
  actions,
  short,
}: {
  room: number;
  brand: number;
  views: number;
  actions: number;
  short: boolean;
}): boolean {
  const needed = short ? Math.min(views, LEAST_VIEWS) : views;
  return views === 0 || brand + needed + actions + BETWEEN <= room;
}

export function showPicked(views: HTMLElement | undefined) {
  const picked = views?.querySelector("[aria-selected=true]");
  picked?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
