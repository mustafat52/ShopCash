import { actionLists } from '../lib/calc'
import { money, showDate } from '../lib/dates'
import { Card, Pill, Empty } from '../components'

const Inv = ({ rows, kind }) => rows.length ? (
  <div className="tw"><table>
    <thead><tr><th>{kind === 'inv' ? 'Invoice' : 'Bill'}</th><th>{kind === 'inv' ? 'Customer' : 'Supplier'}</th><th>Due</th><th className="num">Days over</th><th className="num">Balance</th></tr></thead>
    <tbody>{rows.map((x) => <tr key={x.id}><td>{x.no}</td><td>{x.customer || x.supplier}</td><td>{showDate(x.due)}</td><td className="num">{x.daysOver > 0 ? x.daysOver : ''}</td><td className="num">{money(x.balance)}</td></tr>)}</tbody>
  </table></div>
) : <Empty>Nothing here.</Empty>

export default function Actions({ s }) {
  const a = actionLists(s)
  return (
    <>
      <div className="topbar"><div><h1>Action items</h1><div className="muted">What needs a decision today</div></div></div>
      <Card title="Customers who are overdue" right={`${a.overdueInv.length} invoice(s)`}><Inv rows={a.overdueInv} kind="inv" /></Card>
      <Card title="Suppliers we are overdue with" right={`${a.overdueBills.length} bill(s)`}><Inv rows={a.overdueBills} kind="bill" /></Card>
      <Card title="Customer payments due in the next 7 days" right={`${a.soonInv.length} invoice(s)`}><Inv rows={a.soonInv} kind="inv" /></Card>
      <Card title="Supplier payments due in the next 7 days" right={`${a.soonBills.length} bill(s)`}><Inv rows={a.soonBills} kind="bill" /></Card>
      <Card title="Post-dated cheques clearing in 7 days" right={`${a.pdc.length} bill(s)`}>
        {a.pdc.length ? <div className="tw"><table><thead><tr><th>Bill</th><th>Supplier</th><th>Clears on</th><th className="num">Amount</th></tr></thead><tbody>{a.pdc.map((x) => <tr key={x.id}><td>{x.no}</td><td>{x.supplier}</td><td>{showDate(x.pdcDate)}</td><td className="num">{money(x.balance)}</td></tr>)}</tbody></table></div> : <Empty>Nothing here.</Empty>}
      </Card>
      <Card title="Loan installments due or overdue" right={`${a.loans.length} item(s)`}>
        {a.loans.length ? <div className="tw"><table><thead><tr><th>Loan</th><th>Item</th><th>Due</th><th className="num">Amount</th><th>Status</th></tr></thead><tbody>{a.loans.map((x, i) => <tr key={i}><td>{x.loan}</td><td>{x.label}</td><td>{showDate(x.due)}</td><td className="num">{money(x.amount)}</td><td>{x.status === 'OVERDUE' ? <Pill kind="bad">Overdue</Pill> : <Pill kind="warn">Due soon</Pill>}</td></tr>)}</tbody></table></div> : <Empty>Nothing here.</Empty>}
      </Card>
    </>
  )
}
