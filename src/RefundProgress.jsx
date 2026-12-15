import React from 'react'
import {Check,Clock3,Undo2} from 'lucide-react'
import {localeTag,translate as uiText} from './i18n'
import {vnd} from './catalog'

export default function RefundProgress({order}){
 if(order.status!=='paid'||order.order_state!=='cancelled'||!['pending','refunded'].includes(order.refund_status))return null
 const reference=order.order_history?.find(h=>h.event==='admin_confirm-refund')?.refundRef
 const completed=order.refund_status==='refunded'
 const steps=[
  [Check,'Cancellation approved'],
  [Clock3,'Refund in progress'],
  [Undo2,order.is_test?'Simulated refund completed':'Refund completed'],
 ]
 return <section className="order-progress" aria-label={uiText('Refund progress')}>
  <div className="order-progress-heading">
   <strong>{uiText('Refund progress')}</strong>
   <span>{uiText(order.is_test?'Test order':'Order')}</span>
  </div>
  <ol style={{gridTemplateColumns:'repeat(3,minmax(0,1fr))'}}>
   {steps.map(([Icon,label],i)=><li key={label} className={i<=(completed?2:1)?'is-complete':''}
    aria-current={i===(completed?2:1)?'step':undefined}>
    <span><Icon size={17}/></span><strong>{uiText(label)}</strong>
   </li>)}
  </ol>
  <p><strong>{uiText('Refund amount')} {uiText(vnd(order.total))}</strong></p>
  <p>{uiText(order.is_test?'This refund is simulated. No money will be transferred.':
   completed?'The store has confirmed the refund.':'The store is processing the refund for this cancelled order.')}</p>
  {completed&&!order.is_test&&reference&&<p>{uiText('Refund transaction reference')} · <strong>{reference}</strong></p>}
  {completed&&order.refund_completed_at&&<small><time dateTime={order.refund_completed_at}>{new Date(order.refund_completed_at).toLocaleString(localeTag(),{timeZone:'Asia/Ho_Chi_Minh'})}</time></small>}
 </section>
}
