// ohmtools/design: solid/src/lib/ohmtools/words.ts (copied by `ohmtools-design add`, do not edit)
/** What the design says itself, nearly all of it to screen readers. Everything else comes from the app. */
export const WORDS = {
  en: {
    /** For dates */
    locale: "en",
    close: "Close",
    back: "Back",
    edit: "Edit",
    width: "Sidebar width",
    notifications: "Notifications",
    notificationsTop: "Notifications at the top",
    notificationsBottom: "Notifications at the bottom",
    toastKey: "F6 leads here and back",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    week: "Week",
    reload: "Part of the app is missing. Reload?",
  },
  de: {
    locale: "de",
    close: "Schließen",
    back: "Zurück",
    edit: "Bearbeiten",
    width: "Breite der Seitenleiste",
    notifications: "Meldungen",
    notificationsTop: "Meldungen oben",
    notificationsBottom: "Meldungen unten",
    toastKey: "F6 führt hierher und zurück",
    previousMonth: "Vorheriger Monat",
    nextMonth: "Nächster Monat",
    week: "Woche",
    reload: "Ein Teil der App fehlt. Neu laden?",
  },
};

export type Locale = keyof typeof WORDS;
export type Words = (typeof WORDS)[Locale];
