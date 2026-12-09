import { useMemo, useState } from 'react'
import { actions } from '../lib/data'
import { planFromSettings, forecast } from '../lib/calc'
import { money, addMonths, showDate } from '../lib/dates'
import { Card, Field, Tabs, Tile, useResult, Pill } from '../components'

const monthLabel = (m) => new Date(m + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })

function Assumptions({ s }) {
  const res = useResult()
  const st = s.settings || {}
  const keys = ['plan_start', 'plan_start_loss', 'plan_installment', 'plan_term', 'plan_base_sales', 'plan_base_gp', 'plan_growth', 'plan_p1', 'plan_p2', 'plan_fixed', 'plan_g_cons', 'plan_g_target']
  const [f, setF] = useState(() => Object.fromEntries(keys.map((k) => [k, st[k] ?? ''])))
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const L = [
    ['plan_start', 'First month of the plan', 'date'], ['plan_start_loss', 'Starting cumulative position (loss is negative)'], ['plan_installment', 'Loan installment per month'], ['plan_term', 'Number of installments'],
    ['plan_base_sales', 'Monthly sales to start with'], ['plan_base_gp', 'Monthly gross profit to start with'], ['plan_growth', 'Yearly growth in sales and gross profit (0.15 = 15%)'],
    ['plan_p1', 'Yusuf monthly withdrawal'], ['plan_p2', 'Hunaid monthly withdrawal'], ['plan_fixed', 'Fixed monthly costs'], ['plan_g_cons', 'Cautious growth rate'], ['plan_g_target', 'Target growth rate'],
  ]
  return (
    <Card title="Assumptions" right="Used by the forecast and the scenarios">
      <div className="fgrid">
        {L.map(([k, l, type]) => <Field key={k} label={l} id={`pl-${k}`}><input id={`pl-${k}`} type={type || 'text'} inputMode={type ? undefined : 'decimal'} value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>)}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn primary" onClick={async () => res(await actions.saveSettings(f), 'Assumptions saved.')}>Save assumptions</button></div>
    </Card>
  )
}

function Actuals({ s }) {
  const res = useResult()
  const plan = planFromSettings(s.settings)
  const months = Array.from({ length: 36 }, (_, i) => addMonths(plan.start, i))
  const [draft, setDraft] = useState({})
  const get = (m, k) => draft[m]?.[k] ?? (s.actuals?.[m] ? String(s.actuals[m][k]) : '')
  const setD = (m, k, v) => setDraft((p) => ({ ...p, [m]: { ...p[m], [k]: v } }))
  const save = async (m) => {
    const r = await actions.saveActual({ month: m, sales: get(m, 'sales'), gp: get(m, 'gp') })
    if (res(r, `${monthLabel(m)} saved.`)) setDraft((p) => { const n = { ...p }; delete n[m]; return n })
  }
  return (
    <Card title="Actual results by month" right="Enter real sales and gross profit once a month is over. The forecast then uses them. Clear both boxes to remove a month.">
      <div className="tw"><table>
        <thead><tr><th>Month</th><th className="num">Actual sales</th><th className="num">Actual gross profit</th><th></th></tr></thead>
        <tbody>{months.map((m) => (
          <tr key={m}><td>{monthLabel(m)}</td>
            <td className="num"><input aria-label={`Sales ${monthLabel(m)}`} inputMode="decimal" style={{ width: 130, textAlign: 'right' }} value={get(m, 'sales')} onChange={(e) => setD(m, 'sales', e.target.value)} /></td>
            <td className="num"><input aria-label={`Gross profit ${monthLabel(m)}`} inputMode="decimal" style={{ width: 130, textAlign: 'right' }} value={get(m, 'gp')} onChange={(e) => setD(m, 'gp', e.target.value)} /></td>
            <td>{draft[m] && <button className="btn sm" onClick={() => save(m)}>Save</button>}</td></tr>
        ))}</tbody>
      </table></div>
    </Card>
  )
}

function Forecast({ s, growth, title }) {
  const plan = planFromSettings(s.settings)
  const f = useMemo(() => forecast(plan, s.actuals || {}, growth ?? plan.growth), [s.settings, s.actuals, growth])
  return (
    <>
      <div className="tiles">
        <Tile label="First profitable month" value={f.firstProfit ? monthLabel(f.firstProfit) : 'Not within 36 months'} />
        <Tile label="Position back to zero" value={f.recovered ? monthLabel(f.recovered) : 'Not within 36 months'} />
        <Tile label="Cumulative after 36 months" value={money(f.cum36)} subClass={f.cum36 < 0 ? 'warnc' : 'ok'} />
      </div>
      <Card title={title || 'Profit forecast, 36 months'}>
        <div className="tw"><table>
          <thead><tr><th>Month</th><th className="num">Sales</th><th className="num">Gross profit</th><th className="num">Withdrawals</th><th className="num">Loan</th><th className="num">Fixed costs</th><th className="num">Net</th><th className="num">Cumulative</th><th>Status</th></tr></thead>
          <tbody>{f.rows.map((r) => (
            <tr key={r.month}><td>{monthLabel(r.month)} {r.actual && <Pill kind="info">Actual</Pill>}</td><td className="num">{money(r.sales)}</td><td className="num">{money(r.gp)}</td><td className="num">{money(r.withdrawals)}</td><td className="num">{money(r.loan)}</td><td className="num">{money(r.fixed)}</td><td className="num">{money(r.net)}</td><td className="num"><b>{money(r.cum)}</b></td><td>{r.net >= 0 ? <Pill kind="ok">Profitable</Pill> : <Pill kind="warn">Loss-making</Pill>}</td></tr>
          ))}</tbody>
        </table></div>
      </Card>
    </>
  )
}

function Scenarios({ s }) {
  const plan = planFromSettings(s.settings)
  const sc = [['No growth', 0], ['Cautious', plan.gCons], ['As planned', plan.growth], ['Target', plan.gTarget]]
  const res = sc.map(([n, g]) => ({ n, g, f: forecast(plan, s.actuals || {}, g) }))
  return (
    <Card title="Scenario comparison" right="Same assumptions, different yearly growth">
      <div className="tw"><table>
        <thead><tr><th>Scenario</th><th className="num">Yearly growth</th><th>First profitable month</th><th>Back to zero</th><th className="num">Cumulative after 36 months</th><th className="num">Net in month 36</th></tr></thead>
        <tbody>{res.map((r) => <tr key={r.n}><td>{r.n}</td><td className="num">{(r.g * 100).toFixed(0)}%</td><td>{r.f.firstProfit ? monthLabel(r.f.firstProfit) : 'Not within 36 months'}</td><td>{r.f.recovered ? monthLabel(r.f.recovered) : 'Not within 36 months'}</td><td className="num"><b>{money(r.f.cum36)}</b></td><td className="num">{money(r.f.rows[35].net)}</td></tr>)}</tbody>
      </table></div>
    </Card>
  )
}

export default function Planning({ s }) {
  const [tab, setTab] = useState('forecast')
  return (
    <>
      <div className="topbar"><div><h1>Planning</h1><div className="muted">Profit forecast, actual results and growth scenarios</div></div></div>
      <Tabs value={tab} onChange={setTab} options={[['forecast', 'Forecast'], ['actuals', 'Actual results'], ['scenarios', 'Scenarios'], ['assumptions', 'Assumptions']]} />
      <div style={{ height: 12 }} />
      {tab === 'forecast' ? <Forecast s={s} /> : tab === 'actuals' ? <Actuals s={s} /> : tab === 'scenarios' ? <Scenarios s={s} /> : <Assumptions s={s} />}
    </>
  )
}
