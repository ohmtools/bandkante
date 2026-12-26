// ohmtools/design: solid/src/lib/ohmtools/language.ts (copied by `ohmtools-design add`, do not edit)
import { createLocalStorage } from "@ui-sdk/core";
import { type Accessor, createRoot, createSignal } from "solid-js";

/** What every app speaks */
export const LANGUAGES = ["de", "en"] as const;

export type Language = (typeof LANGUAGES)[number];

const isIt = (text: string | null) => (language: Language) => language === text;
const languageIn = (tag: string) =>
  LANGUAGES.find(isIt(tag.toLowerCase().replace(/-.*/, "")));

/** The one chosen here, else the first of the device's languages that the app speaks */
export const languageOf = (
  chosen: string | null,
  ofDevice: readonly string[],
): Language =>
  LANGUAGES.find(isIt(chosen)) ??
  ofDevice.map(languageIn).find((language) => language !== undefined) ??
  "en";

/** Some web views leave the list empty. */
const ofDevice = () =>
  navigator.languages.length ? navigator.languages : [navigator.language];

/** The device's languages, also when they change while the page is open or sleeps in the history */
export function createDeviceLanguages(): Accessor<readonly string[]> {
  const [languages, setLanguages] = createRoot(() => createSignal(ofDevice()));
  const look = () => void setLanguages(ofDevice());
  addEventListener("languagechange", look);
  addEventListener("pageshow", ({ persisted }) => persisted && look());
  return languages;
}

/** The app's language, one for all of it: created once, beside the texts. `key` is its name in the storage. */
export function createLanguage(key: string): {
  language: Accessor<Language>;
  /** Holds in every open tab, and until the page is left where nothing can be stored */
  chooseLanguage: (language: Language) => void;
} {
  const storage = createLocalStorage(key);
  const deviceLanguages = createDeviceLanguages();
  const [chosen, setChosen] = createRoot(() => createSignal(storage.get()));
  storage.subscribe(setChosen);
  // WebKit may drop what another tab says to a page that sleeps in the history.
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted) setChosen(storage.get());
  });
  return {
    language: () => languageOf(chosen(), deviceLanguages()),
    chooseLanguage: (language) => {
      if (!storage.set(language)) setChosen(language);
    },
  };
}
