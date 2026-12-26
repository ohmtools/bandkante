// ohmtools/design: solid/src/lib/ohmtools/escape.ts (copied by `ohmtools-design add`, do not edit)
/** Does this `keydown` leave the page? */
export function goesBack(event: KeyboardEvent, page: Element): boolean {
  if (event.key !== "Escape" || event.repeat || event.defaultPrevented)
    return false;
  // Safari ends the composition before the keydown, only 229 still tells (WebKit bug 165004).
  if (event.isComposing || event.keyCode === 229) return false;
  if (page.closest("[inert]")) return false;
  return event.target === document.body || page.contains(event.target as Node);
}
