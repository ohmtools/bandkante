import type { Both } from "~/lib/language";
import { createLanguage } from "~/lib/ohmtools/language";
import { say, type TextKey } from "~/lib/texts";

export const { language, chooseLanguage } = createLanguage("bandkante-locale");

/** A text of the dictionaries in the present language */
export const text = (key: TextKey, values?: Parameters<typeof say>[2]) =>
  say(language(), key, values);

/** A text that lies beside its data, as in the guide's steps */
export const inLanguage = (text: Both): string => text[language()];
