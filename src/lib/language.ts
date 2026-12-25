export const LANGUAGES = ["de", "en"] as const;

export type Language = (typeof LANGUAGES)[number];

/** A text in every language of the app */
export type Both = Record<Language, string>;

const languageIn = (tag: string) =>
  LANGUAGES.find((language) => language === tag.split("-")[0].toLowerCase());

/** The one chosen here, else the first of the device's languages that the app speaks */
export const languageOf = (
  chosen: string | null,
  ofDevice: readonly string[],
): Language =>
  LANGUAGES.find((language) => language === chosen) ??
  ofDevice.map(languageIn).find((language) => language !== undefined) ??
  "en";
