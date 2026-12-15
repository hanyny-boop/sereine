/** All values are bound RPC parameters, never PostgREST/SQL expressions. */
export function parseAdminOrderQuery(input: unknown = {}, page: unknown = 1) {
 if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid order filters.')
 const filters = input as Record<string, unknown>
 const choice = (key: string, allowed: string[]) => {
  const value = filters[key] ?? 'all'
  if (typeof value !== 'string' || !allowed.includes(value)) throw Error('Invalid order filters.')
  return value
 }
 const query = filters.query ?? ''
 if (typeof query !== 'string' || query.length > 120 || /[\u0000-\u001f]/.test(query)) throw Error('Use up to 120 characters to search orders.')
 const selectedPage = Number(page)
 if (!Number.isSafeInteger(selectedPage) || selectedPage < 1 || selectedPage > 1000000) throw Error('Invalid page number.')
 const day = (key: string) => {
  const value = filters[key]
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value) throw Error('Choose valid order dates.')
  return value
 }
 const start = day('from'), end = day('to')
 if (start && end && start > end) throw Error('The end date must be on or after the start date.')
 // Store dates use Ho Chi Minh City time; the end date includes the full day.
 const atMidnight = (value: string) => Date.parse(value + 'T00:00:00+07:00')
 return {page:selectedPage, from:(selectedPage-1)*100, to:selectedPage*100-1, params:{
  p_query:query.trim(),
  p_stage:choice('stage',['all','confirmation','preparing','shipped','delivered','on_hold','cancelled','expired','failed','payment_review']),
  p_payment:choice('payment',['all','pending','paid','failed','cancelled','expired','refund_requested','refund_pending','refunded']),
  p_kind:choice('kind',['all','test','real']),
  p_from:start ? new Date(atMidnight(start)).toISOString() : null,
  p_until:end ? new Date(atMidnight(end)+86400000).toISOString() : null
 }}
}
