import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import './index.css'
import { followLocaleOfOtherTabs, getLocale, m } from '@/i18n'
import { guardEdgeSwipes } from '@/lib/edge-swipe'
import { keepPageInPlace } from '@/lib/no-scroll'
import { keepFieldsAboveKeyboard } from '@/lib/ohmtools/keyboard'

document.documentElement.lang = getLocale()
document.title = m.appTitle
followLocaleOfOtherTabs()
// The app writes its address with replaceState, which fires no hashchange: only a new link in the same tab does.
window.addEventListener('hashchange', () => location.reload())
keepPageInPlace()
keepFieldsAboveKeyboard()
guardEdgeSwipes()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
