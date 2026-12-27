// ohmtools/design: solid/src/lib/ohmtools/header-row.ts (copied by `ohmtools-design add`, do not edit)
/** In rem, between brand, divider, views and actions, as `AppShell` draws them */
const GAPS = 3;
const DIVIDER = 1;
/** In rem. Less shows no whole tab: then the views do not stay in the row even on a short screen. */
const LEAST_VIEWS = 4;

/** Has the header views, and room for them beside the rest? In px, brand and actions with the header's padding at their side. On a short screen the views may scroll. */
export function fitsOneRow(widths: {
  header: number;
  brand: number;
  views: number;
  actions: number;
  rem: number;
  short: boolean;
}): boolean {
  const { header, brand, views, actions, rem, short } = widths;
  if (!header) return true; // Not measured yet
  if (!views) return false;
  const room = header - brand - actions - GAPS * rem - DIVIDER;
  return room >= (short ? Math.min(views, LEAST_VIEWS * rem) : views);
}
