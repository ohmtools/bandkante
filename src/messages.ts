import { APP_NAME } from '@/lib/app'

/** Alle Texte der Oberfläche auf Deutsch; `en` muss dieselben Schlüssel haben (Typ `Messages`). */
export const de = {
  appTitle: APP_NAME,
  footerNote: 'Rechnet vollständig im Browser, auch offline.',
  credits: 'KaTeX · React · shadcn/ui',
  sourceCode: 'Quellcode auf GitHub',

  simsLabel: 'Simulationen',
  simCrystal: 'Halbleiter',
  simJunction: 'pn-Übergang',
  simBipolar: 'Bipolartransistor',
  simMosfet: 'MOSFET',
  settings: 'Einstellungen',
  settingsGeneral: 'Allgemein',
  themeHint: 'Hell oder dunkel folgt dem Gerät.',
  back: 'Zurück',
  close: 'Schließen',
  measurement: 'Messung',
  map: 'Landkarte der Effekte',
  mapShort: 'Landkarte',
  guide: 'Anleitung',

  language: 'Sprache',
  about: 'Über',
  installTitle: 'Installieren',
  installApp: 'Als App installieren',
  installDescription: 'Dann startet sie wie eine App und läuft ohne Internet.',
  iosStep1: 'In Safari auf „Teilen“ tippen.',
  iosStep2: '„Zum Home-Bildschirm“ wählen.',
  offlineReady: 'Bereit für die Nutzung ohne Internet',
  updateReady: 'Eine neue Version ist da.',
  reload: 'Neu laden',
}

export type Messages = typeof de

export const en: Messages = {
  appTitle: APP_NAME,
  footerNote: 'Computes entirely in the browser, offline too.',
  credits: 'KaTeX · React · shadcn/ui',
  sourceCode: 'Source code on GitHub',

  simsLabel: 'Simulations',
  simCrystal: 'Semiconductor',
  simJunction: 'pn junction',
  simBipolar: 'Bipolar transistor',
  simMosfet: 'MOSFET',
  settings: 'Settings',
  settingsGeneral: 'General',
  themeHint: 'Light or dark follows the device.',
  back: 'Back',
  close: 'Close',
  measurement: 'Measurement',
  map: 'Map of effects',
  mapShort: 'Map',
  guide: 'Guide',

  language: 'Language',
  about: 'About',
  installTitle: 'Install',
  installApp: 'Install as an app',
  installDescription: 'It then starts like an app and runs without internet.',
  iosStep1: 'In Safari, tap “Share”.',
  iosStep2: 'Choose “Add to Home Screen”.',
  offlineReady: 'Ready to use offline',
  updateReady: 'A new version is available.',
  reload: 'Reload',
}
