import {
  type BaseTemplateArgs,
  flatten,
  resolveTemplate,
} from "@solid-primitives/i18n";

import type { Language } from "~/lib/language";

import { de } from "./de";
import { en } from "./en";

const DICTIONARIES = { de: flatten(de), en: flatten(en) };

export type TextKey = keyof typeof de;

export const say = (
  language: Language,
  key: TextKey,
  values?: BaseTemplateArgs,
): string => resolveTemplate(DICTIONARIES[language][key], values);
