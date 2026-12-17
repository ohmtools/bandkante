import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import './index.css'
import { followLocaleOfOtherTabs, getLocale, m } from '@/i18n'
import { keepPageInPlace } from '@/lib/no-scroll'

// Screenreader und Übersetzungsangebote lesen die Sprache der Seite hier ab.
document.documentElement.lang = getLocale()
document.title = m.appTitle
followLocaleOfOtherTabs()
// Ein neuer Link im selben Tab ändert nur die Adresse nach „#“ (kein Neuladen): den Zustand neu
// lesen. Die App selbst schreibt die Adresse mit replaceState, das löst kein hashchange aus.
window.addEventListener('hashchange', () => location.reload())
// Die Seite scrollt nie, auch nicht, wenn Safari sie für ein Eingabefeld verschiebt
keepPageInPlace()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
