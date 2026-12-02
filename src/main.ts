import '@fontsource-variable/chivo'
import '@fontsource-variable/ibm-plex-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/inter'
import './style.css'
import './suite/folio.css'
import './tasks/tasks.css'
import './tasks/dnd.css'
import './suite/ui.css'
import { createApp } from 'vue'
import App from './App.vue'
import { keepShell } from './suite/version'

createApp(App).mount('#app')

// Keeps the app's shell on this device, so an installed part opens without a network (vite.config.ts, VitePWA).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void import('virtual:pwa-register').then(({ registerSW }) => keepShell(registerSW))
}
