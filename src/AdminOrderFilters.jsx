import React, {useState} from 'react'
import {Search, SlidersHorizontal, X} from 'lucide-react'
import {translate as uiText, useLanguage} from './i18n'
import './admin-order-filters.css'

export const emptyOrderFilters={query:'',stage:'all',payment:'all',kind:'all',from:'',to:''}
const groups=[
 ['stage','Order status',[['all','All statuses'],['confirmation','Awaiting confirmation'],['preparing','Preparing delivery'],['shipped','Shipped'],['delivered','Delivered'],['on_hold','On hold'],['cancelled','Cancelled'],['expired','Expired'],['failed','Payment failed'],['payment_review','Payment review']]],
 ['payment','Payment status',[['all','All'],['pending','Unpaid'],['paid','Paid'],['refund_requested','Refund requested'],['refund_pending','Awaiting refund'],['refunded','Refund completed'],['failed','Payment failed'],['cancelled','Cancelled'],['expired','Expired']]],
 ['kind','Order type',[['all','All'],['test','Test order'],['real','Real order']]]
]
export default function AdminOrderFilters({applied,busy,onApply}) {
 useLanguage()
 const [draft,setDraft]=useState(applied),[error,setError]=useState('')
 const changed=Object.keys(emptyOrderFilters).some(key=>draft[key]!==applied[key])
 const active=Object.keys(emptyOrderFilters).some(key=>draft[key]!==emptyOrderFilters[key])
 const change=(key,value)=>{setDraft(current=>({...current,[key]:value}));setError('')}
 function submit(e){e.preventDefault();if(busy)return;if(draft.from&&draft.to&&draft.from>draft.to){setError('The end date must be on or after the start date.');return}setError('');onApply({...draft,query:draft.query.trim()})}
 return <form className="admin-order-filters" onSubmit={submit} aria-label={uiText('Search and filter orders')}>
  <div className="admin-order-search"><label htmlFor="admin-order-query">{uiText('Find an order')}</label>
   <div className="admin-order-search-field"><Search size={19} aria-hidden="true"/><input id="admin-order-query" type="search" maxLength={120} value={draft.query} onChange={e=>change('query',e.target.value)} placeholder={uiText('Order reference, customer name, email or phone')}/></div>
  </div>
  <div className="admin-order-filter-fields">
   {groups.map(([key,label,options])=><label key={key}>{uiText(label)}<select value={draft[key]} onChange={e=>change(key,e.target.value)}>{options.map(([value,title])=><option key={value} value={value}>{uiText(title)}</option>)}</select></label>)}
   <label>{uiText('From date')}<input type="date" value={draft.from} max={draft.to||'9999-12-31'} onChange={e=>change('from',e.target.value)}/></label>
   <label>{uiText('To date')}<input type="date" value={draft.to} min={draft.from||'0001-01-01'} max="9999-12-31" onChange={e=>change('to',e.target.value)}/></label>
  </div>
  <div className="admin-order-filter-footer"><span>{uiText('Order dates use Vietnam time (GMT+7).')}{changed&&<> {uiText('Apply to update results.')}</>}</span>
   <div><button type="button" className="admin-filter-clear" disabled={busy||!active&&!changed} onClick={()=>{setDraft({...emptyOrderFilters});setError('');onApply({...emptyOrderFilters})}}><X size={16} aria-hidden="true"/>{uiText('Clear filters')}</button><button type="submit" className="button dark" disabled={busy}><SlidersHorizontal size={16} aria-hidden="true"/>{uiText(busy?'Searching…':'Apply filters')}</button></div>
  </div>
  {error&&<p className="error" role="alert">{uiText(error)}</p>}
 </form>
}
