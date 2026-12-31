import { useEffect, useState } from 'react'
import { useState as useS } from 'react'
import { useStore, actions, LIVE } from './lib/data'
import Dashboard from './screens/Dashboard'
import Sales from './screens/Sales'
import Purchases from './screens/Purchases'
import Expenses from './screens/Expenses'
import Custody from './screens/Custody'
import Bank from './screens/Bank'
import DayClose from './screens/DayClose'
import Loans from './screens/Loans'
import Reports from './screens/DailyReport'
import Accountant from './screens/Accountant'
import Phone from './screens/Phone'
import Setup from './screens/Setup'
import Daily from './screens/Daily'
import Actions from './screens/Actions'
import Planning from './screens/Planning'
import DataBackup from './screens/DataBackup'
import Customers from './screens/Customers'
import Activity from './screens/Activity'
import Supplier from './screens/Supplier'
import { usePwa, OfflineBar, InstallHint } from './pwa'
import PageGuide from './guides'
import { PartyProvider } from './party'
import PartyProfile from './PartyProfile'

const GROUPS = [
  { title: '', items: [['dashboard', 'Dashboard'], ['actions', 'Action items']] },
  { title: 'Daily work', items: [['sales', 'Sales'], ['customers', 'Customers'], ['purchases', 'Purchases'], ['expenses', 'Expenses'], ['custody', 'Cash with owners'], ['dayclose', 'Close the day']] },
  { title: 'Money', items: [['bank', 'Bank'], ['daily', 'Daily cash flow'], ['loans', 'Loans']] },
  { title: 'Review', items: [['reports', 'Daily report'], ['backup', 'Data Backup']] },
  { title: 'Settings', items: [['setup', 'Setup'], ['activity', 'Activity log']] },
]
const SCREENS = { dashboard: Dashboard, actions: Actions, custody: Custody, sales: Sales, purchases: Purchases, expenses: Expenses, bank: Bank, daily: Daily, dayclose: DayClose, loans: Loans, reports: Reports, planning: Planning, backup: DataBackup, setup: Setup, customers: Customers, customer: Customers, activity: Activity, supplier: Supplier }

const useWide = () => {
  const [w, setW] = useState(() => window.innerWidth > 760)
  useEffect(() => { const f = () => setW(window.innerWidth > 760); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return w
}
const useRoute = () => {
  const get = () => location.hash.replace('#/', '') || 'dashboard'
  const [r, setR] = useState(get)
  useEffect(() => { const f = () => setR(get()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  return [r, (k) => { location.hash = '#/' + k }]
}

function LiveLogin() {
  const [email, setEmail] = useS('')
  const [pw, setPw] = useS('')
  const [err, setErr] = useS('')
  const [busy, setBusy] = useS(false)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    const r = await actions.signIn(email, pw)
    if (r && r.error) setErr(r.error)
    setBusy(false)
  }
  return (
    <div className="login"><form className="login-box" onSubmit={submit}>
      <h1>Shop Cash</h1>
      <div className="muted">Sign in with your own email and password.</div>
      <div className="field"><label htmlFor="li-e">Email</label><input id="li-e" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div className="field"><label htmlFor="li-p">Password</label><input id="li-p" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
      {err && <div className="callout bad" role="alert">{err}</div>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
    </form></div>
  )
}

function NotConnected() {
  return (
    <div className="login"><div className="login-box">
      <h1>Shop Cash</h1>
      <div className="callout warn">This app is not connected to its database yet. In Vercel, add the settings VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see the README), then deploy again.</div>
    </div></div>
  )
}

export default function App() {
  const s = useStore()
  const wide = useWide()
  const [fullRoute, go] = useRoute()
  const [route, ...restRoute] = fullRoute.split('/')
  const routeParam = restRoute.join('/')
  const navKey = route === 'supplier' ? 'purchases' : route === 'customer' ? 'customers' : route
  const [preview, setPreview] = useState(false)
  const pwa = usePwa()
  if (!LIVE) return <NotConnected />
  if (!s.ready) return <div className="login"><div className="login-box"><h1>Shop Cash</h1><div className="muted">Loading...</div></div></div>
  if (!s.user) return <LiveLogin />
  if (!s.loaded) return (
    <div className="login"><div className="login-box"><h1>Shop Cash</h1>
      {s.loadError ? <><div className="callout bad" role="alert">{s.loadError}</div><button className="btn" onClick={() => actions.retry()}>Try again</button><button className="btn" onClick={() => actions.logout()}>Sign out</button></> : <div className="muted">Loading your figures...</div>}
    </div></div>
  )
  const owner = s.user.role === 'owner'
  const logout = <button onClick={() => actions.logout()}>Sign out</button>

  if (!owner) return (
    <div className="app">
      <aside className="side"><div className="brand">Shop Cash</div><a className="on" href="#/">Today's register</a>
        <div className="foot"><span>{s.user.name}</span>{logout}</div></aside>
      <main className="main"><OfflineBar online={pwa.online && !s.stale} /><PageGuide id="accountant" /><Accountant s={s} /></main>
    </div>
  )

  if (!wide || preview) return (
    <PartyProvider canEdit={false}>
      <div className={preview && wide ? 'phone-stage' : ''}>
        <div className={preview && wide ? 'phone-frame' : 'phone-full'}>
          <OfflineBar online={pwa.online && !s.stale} /><Phone s={s} pwa={pwa} />
        </div>
        {preview && wide && <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}><button className="btn dark" onClick={() => setPreview(false)}>Back to desktop view</button></div>}
      </div>
      <PartyProfile s={s} />
    </PartyProvider>
  )

  const Screen = SCREENS[route] || Dashboard
  return (
    <PartyProvider>
    <div className="app">
      <aside className="side">
        <div className="brand">Shop Cash</div>
        <nav aria-label="Main menu">
          {GROUPS.map((g) => (
            <div className="navgroup" key={g.title || 'top'}>
              {g.title && <div className="navhead">{g.title}</div>}
              {g.items.map(([k, l]) => <a key={k} href={'#/' + k} aria-current={navKey === k || (k === 'dashboard' && !SCREENS[route]) ? 'page' : undefined} className={navKey === k || (k === 'dashboard' && !SCREENS[route]) ? 'on' : ''}>{l}</a>)}
            </div>
          ))}
        </nav>
        <div className="foot">
          <span>{s.user.name}</span>
          <button onClick={() => setPreview(true)}>Preview phone view</button>
          {logout}
        </div>
      </aside>
      <main className="main"><OfflineBar online={pwa.online && !s.stale} /><PageGuide key={SCREENS[route] ? route : 'dashboard'} id={SCREENS[route] ? route : 'dashboard'} /><Screen s={s} go={go} param={routeParam} /></main>
    </div>
    <PartyProfile s={s} />
    </PartyProvider>
  )
}