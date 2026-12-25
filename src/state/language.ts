import { flatten, resolveTemplate, translator } from "@solid-primitives/i18n";
import { createLocalStorage } from "@ui-sdk/core";
import { createRoot, createSignal } from "solid-js";

import { type Both, type Language, languageOf } from "~/lib/language";
import { toast } from "~/lib/ohmtools/toasts";
import { de } from "~/lib/texts/de";
import { en } from "~/lib/texts/en";

const storage = createLocalStorage("bandkante-locale");
const [chosen, setChosen] = createRoot(() => createSignal(storage.get()));
storage.subscribe(setChosen);
// Another tab may have chosen one while this page slept in the history.
addEventListener("pageshow", ({ persisted }) => {
  if (persisted) setChosen(storage.get());
});

/** Some web views leave the list empty. */
const ofDevice = () =>
  navigator.languages.length ? navigator.languages : [navigator.language];

export const language = (): Language => languageOf(chosen(), ofDevice());

const DICTIONARIES = { de: flatten(de), en: flatten(en) };

/** A text of the dictionaries */
export const text = translator(() => DICTIONARIES[language()], resolveTemplate);

/** A text that lies beside its data, as in the guide's steps */
export const inLanguage = (text: Both): string => text[language()];

/** Holds in every open tab. Where it cannot be stored the language stays, or it would be back at the next start. */
export function chooseLanguage(language: Language) {
  if (storage.set(language)) return;
  toast(text("languageKept"), {
    id: "language",
    description: text("languageKeptText"),
  });
}
