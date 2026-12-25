// ohmtools/design: solid/src/lib/ohmtools/controls.ts (copied by `ohmtools-design add`, do not edit)
const EDITABLE = "[contenteditable]:not([contenteditable=false])";
const CONTROL = `button, a[href], input, select, textarea, summary, ${EDITABLE}, [tabindex]:not([tabindex='-1'])`;
const NO_KEYBOARD =
  "[readonly], [inputmode=none], [type=button], [type=checkbox], [type=color], [type=file], [type=image], [type=radio], [type=range], [type=reset], [type=submit]";

/** The control that is or holds what an event hit */
export const controlAt = (target: EventTarget | null) =>
  (target instanceof Element && target.closest<HTMLElement>(CONTROL)) ||
  undefined;

export const canHaveFocus = (one: Element) =>
  !one.matches(":disabled") &&
  !one.closest("[inert]") &&
  one.checkVisibility({ visibilityProperty: true });

/** What can be used in an element and is reached by Tab, in this order */
export const controlsIn = (element: Element) =>
  [...element.querySelectorAll<HTMLElement>(CONTROL)].filter(
    (one) =>
      !one.matches("[tabindex='-1'], [aria-disabled=true]") &&
      canHaveFocus(one),
  );

/** Does a phone show its keyboard, or the wheel of a `select`, once this has the focus? */
export const opensKeyboard = (one: Element) =>
  one.matches(`input, select, textarea, ${EDITABLE}`) &&
  !one.matches(NO_KEYBOARD);
