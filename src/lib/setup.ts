/** What sets the device up stands on the bench, on phones `behind` a button. `popup`: which of its controls has one open. */
export type Setup = { behind: boolean; open: boolean; popup: string | null }

/** An open popup goes along: the button then opens with it. Back on the bench there is nothing left to open. */
export const turned = (setup: Setup, behind: boolean): Setup => ({ behind, open: behind && (setup.open || setup.popup !== null), popup: setup.popup })

export const opened = (setup: Setup, open: boolean): Setup => ({ ...setup, open, popup: open ? setup.popup : null })

/** The one that closes may do so after the next has opened. */
export const popupOpened = (setup: Setup, name: string, open: boolean): Setup => (open || setup.popup === name ? { ...setup, popup: open ? name : null } : setup)
