import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces/opsz.css'
import '@fontsource-variable/fraunces/opsz-italic.css'
import '@fontsource/plus-jakarta-sans/400.css'
import '@fontsource/plus-jakarta-sans/500.css'
import '@fontsource/plus-jakarta-sans/600.css'
import './index.css'
import App from './App'
import PhoneApp from './phone/PhoneApp'
import { isPhone } from './phone/pairing'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isPhone() ? <PhoneApp /> : <App />}
  </StrictMode>,
)

// Installable app: register the offline service worker where the browser allows one
// (not inside sandboxed previews, and not during local development).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}
