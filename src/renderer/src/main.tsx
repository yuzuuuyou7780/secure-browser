import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

const log = (m: string): void => {
  try {
    window.api.setPrefs({ __rerror: m })
  } catch {
    /* ignore */
  }
}
window.onerror = (msg, src, line, _col, err): void => log(String(err?.stack || msg) + ' @' + src + ':' + line)
window.addEventListener('unhandledrejection', (e) =>
  log('REJECT: ' + String((e.reason as Error)?.stack || e.reason))
)
log('mount-start')
try {
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<App />)
  setTimeout(() => log('mount-ok'), 1500)
} catch (e) {
  log('RENDER: ' + String((e as Error)?.stack || e))
}
