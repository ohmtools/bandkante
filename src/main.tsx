import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import './index.css'
import { followLocaleOfOtherTabs, getLocale, m } from '@/i18n'
import { guardEdgeSwipes } from '@/lib/edge-swipe'
import { keepPageInPlace } from '@/lib/no-scroll'
import { keepFieldsAboveKeyboard } from '@/lib/ohmtools/keyboard'

// Screenreader und Übersetzungsangebote lesen die Sprache der Seite hier ab.
document.documentElement.lang = getLocale()
document.title = m.appTitle
followLocaleOfOtherTabs()
// Ein neuer Link im selben Tab ändert nur die Adresse nach „#“ (kein Neuladen): den Zustand neu
// lesen. Die App selbst schreibt die Adresse mit replaceState, das löst kein hashchange aus.
window.addEventListener('hashchange', () => location.reload())
// Die Seite scrollt nie, auch nicht, wenn Safari sie für ein Eingabefeld verschiebt
keepPageInPlace()
// Das Feld, in das getippt wird, bleibt über der Bildschirmtastatur (auf dem iPad schiebt Safari
// es nicht zuverlässig darüber)
keepFieldsAboveKeyboard()
// Ziehen am Bildschirmrand blättert nicht im Verlauf (Griffe der äußeren Gebiete, Regler am Anschlag)
guardEdgeSwipes()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
