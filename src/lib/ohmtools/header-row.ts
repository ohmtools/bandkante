// ohmtools/design: solid/src/lib/ohmtools/header-row.ts (copied by `ohmtools-design add`, do not edit)
/** Between brand, divider, views and actions, and the divider itself: as `AppShell` draws them */
const GAPS = 3 * 16 + 1;
/** Less shows no whole tab: then the views do not stay in the row even on a short screen. */
const LEAST_VIEWS = 64;

/** In px, brand and actions with the header's padding at their side. On a short screen the views may scroll. */
export function fitsOneRow(widths: {
  header: number;
  brand: number;
  views: number;
  actions: number;
  short: boolean;
}): boolean {
  const { header, brand, views, actions, short } = widths;
  if (!views) return true;
  const room = header - brand - actions - GAPS;
  return room >= (short ? Math.min(views, LEAST_VIEWS) : views);
}
