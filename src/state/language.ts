import { flatten, resolveTemplate, translator } from "@solid-primitives/i18n";

import type { Both } from "~/lib/language";
import { createLanguage } from "~/lib/ohmtools/language";
import { de } from "~/lib/texts/de";
import { en } from "~/lib/texts/en";

export const { language, chooseLanguage } = createLanguage("bandkante-locale");

const DICTIONARIES = { de: flatten(de), en: flatten(en) };

/** A text of the dictionaries */
export const text = translator(() => DICTIONARIES[language()], resolveTemplate);

/** A text that lies beside its data, as in the guide's steps */
export const inLanguage = (text: Both): string => text[language()];
