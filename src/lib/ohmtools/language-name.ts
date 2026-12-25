// ohmtools/design: solid/src/lib/ohmtools/language-name.ts (copied by `ohmtools-design add`, do not edit)
/** What a language calls itself: "Deutsch", "English" */
export const languageName = (locale: string) =>
  new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;
