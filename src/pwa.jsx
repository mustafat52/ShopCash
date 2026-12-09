import { useEffect, useState } from 'react'

export function usePwa() {
  const [evt, setEvt] = useState(null)
  const [online, setOnline] = useState(navigator.onLine)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone
  useEffect(() => {
    const a = (e) => { e.preventDefault(); setEvt(e) }
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('beforeinstallprompt', a); window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('beforeinstallprompt', a); window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  return { online, standalone, canInstall: !!evt && !standalone, ios: ios && !standalone, install: async () => { if (evt) { evt.prompt(); await evt.userChoice; setEvt(null) } } }
}

export function OfflineBar({ online }) {
  return online ? null : <div className="demo-bar" role="status">No connection. Showing the last saved figures. Nothing can be entered until you are back online.</div>
}

export function InstallHint({ pwa }) {
  if (pwa.canInstall) return <button className="btn sm" onClick={pwa.install}>Install app</button>
  if (pwa.ios) return <span className="muted small">To install: Share, then Add to Home Screen</span>
  return null
}
