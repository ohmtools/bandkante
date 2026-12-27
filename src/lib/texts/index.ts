import { type BaseTemplateArgs, resolveTemplate } from "@solid-primitives/i18n";

import type { Language } from "~/lib/language";

import { de } from "./de";
import { en } from "./en";

const DICTIONARIES = { de, en };

export type TextKey = keyof typeof de;

/** A text of the dictionaries, with `values` in its places */
export const say = (
  language: Language,
  key: TextKey,
  values?: BaseTemplateArgs,
): string => resolveTemplate(DICTIONARIES[language][key], values);
