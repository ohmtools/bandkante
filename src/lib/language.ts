import type { Language } from "~/lib/ohmtools/language";

export type { Language };

/** A text in every language of the app */
export type Both = Record<Language, string>;
