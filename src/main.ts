import '@fontsource-variable/chivo'
import '@fontsource-variable/ibm-plex-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/inter'
import './style.css'
import './suite/colours.css'
import './suite/folio.css'
import './tasks/tasks.css'
import './tasks/card.css'
import './tasks/dnd.css'
import './slides/slides.css'
import './suite/ui.css'
import { createApp } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import { keepShell } from './suite/version'

createApp(App).mount('#app')

// Keeps the app's shell on this device, so an installed part opens without a network (vite.config.ts, VitePWA).
// Imported with the main script, not as a chunk of its own: the service worker keeps only the page and the main
// script, so a kept page whose register chunk a later deploy removed never registered, never saw the newer build and
// stayed on the old one (404 on assets/virtual_pwa-register-*.js, 2 Dec 2026).
if (import.meta.env.PROD && 'serviceWorker' in navigator) keepShell(registerSW)
