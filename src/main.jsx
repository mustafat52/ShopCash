import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App'
import { ToastProvider } from './components'

createRoot(document.getElementById('root')).render(<ToastProvider><App /></ToastProvider>)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
