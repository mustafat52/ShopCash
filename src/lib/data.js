// Data layer: Supabase only. The pure calculation helpers live in calc.js.
import * as live from './live'

export const LIVE = live.configured
export const actions = live.actions
export const useStore = live.useStore
export { allocateOldestFirst, invoicesView, billsView, nextInvoiceNo, nextBillNo, statementInfo } from './calc'
