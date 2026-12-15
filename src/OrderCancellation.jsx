import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useEffect,useRef,useState} from 'react'
import {canCancelOrder,canRequestCancellation} from './order-display'
import {RefundAccount} from './RefundAccount'
import {orderAction} from './order-api'

export default function OrderCancellation({order,supabase,onChanged,onNotice}) {const vi=useLanguage()==='vi',refund=order.payment_mode==='sepay_live'&&order.status==='paid';
  const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[busy,setBusy]=useState(false)
  const [error,setError]=useState(''),[feedback,setFeedback]=useState('')
  const trigger=useRef(null),heading=useRef(null),inFlight=useRef(false),wasOpen=useRef(false)
  const request=canRequestCancellation(order),eligible=canCancelOrder(order)||request,formId=`cancel-order-${order.id}`
  useEffect(()=>{setFeedback('')},[order.id,order.revision])
  useEffect(()=>{if(open)heading.current?.focus();else if(wasOpen.current)trigger.current?.focus();wasOpen.current=open},[open])
  function keepOrder(){setOpen(false);setError('')}
  async function cancel(e){
    e.preventDefault()
    if(inFlight.current||!eligible)return
    if(reason.trim().length<3){setError('Please enter a reason with at least 3 characters.');return}
    const fields=new FormData(e.currentTarget)
    const refundAccount=refund?{bank:fields.get('bank').trim(),number:fields.get('number').trim(),holder:fields.get('holder').trim(),confirmed:fields.has('verified')}:null
    if(refund&&(refundAccount.bank.length<2||refundAccount.holder.length<2||/[0-9]/.test(refundAccount.holder)||!refundAccount.confirmed)){
      setError(vi?'Vui lòng kiểm tra ngân hàng và tên chủ tài khoản.':'Check the bank and account holder.');return
    }
    inFlight.current=true;setBusy(true);setError('')
    try{
      const result=await orderAction(supabase,order.id,'cancel',{revision:order.revision,reason:reason.trim(),...(refund?{refundAccount}:{})})
      if(result?.orderState!=='cancelled'&&!result?.cancellationRequested)throw Error('Cancellation has not been confirmed. Refresh your order before trying again.')
      const message=refund&&result.cancellationRequested?(vi?'Đã gửi yêu cầu hoàn tiền. Bạn có thể theo dõi trong Đơn hàng của tôi.':'Refund requested. Track it in My orders.'):result.cancellationRequested?'Cancellation requested. The store will review it before cancelling your order.':'Order cancelled. You can find it under Cancelled.'
      setFeedback(message);setOpen(false)
      onNotice?.(message)
      await onChanged?.()
    }catch(e){setError(e.message);await onChanged?.()}
    finally{inFlight.current=false;setBusy(false)}
  }
  if(refund&&['pending','refunded'].includes(order.refund_status))return <p className="ad-cancel-feedback" role="status">{order.refund_status==='refunded'?(vi?'Cửa hàng đã xác nhận hoàn tiền':'Store confirmed the refund'):(vi?'Đang xử lý hoàn tiền':'Refund in progress')} · {Number(order.total).toLocaleString('vi-VN')} ₫</p>
  if(refund&&order.cancellation_requested)return <p role="status">{vi?'Đã gửi yêu cầu hoàn tiền · Chờ cửa hàng duyệt':'Refund requested · Awaiting store review'}</p>
  if(order.cancellation_requested)return <p className="ad-cancel-feedback" role="status">{uiText("Cancellation requested · Awaiting store review. ")}{uiText(order.is_test?'This is a sandbox order; no real refund is due.':'Your payment remains recorded; a refund is not yet confirmed.')}</p>
  if(feedback)return <p className="ad-cancel-feedback" role="status">{uiText(feedback)}</p>
  if(!eligible)return open?<p className="ad-cancel-feedback" role="status">{uiText("This order has changed and can no longer be cancelled. Please review its latest status.")}</p>:null
  return <section className="ad-cancellation" aria-label={uiText("Cancel this order")}>
    {refund&&!open&&order.order_requests?.some(r=>r.kind==='cancel'&&r.status==='declined')&&<p>{vi?'Yêu cầu trước chưa được duyệt. Vui lòng liên hệ cửa hàng nếu cần hỗ trợ.':'Previous request declined. Contact the store if you need help.'}</p>}
    {!open?<button ref={trigger} className="ad-cancel-trigger" aria-expanded={false} aria-controls={formId} onClick={()=>setOpen(true)}>{refund?(vi?'Yêu cầu hoàn tiền':'Request refund'):uiText(request?'Request cancellation':'Cancel order')}</button>:
      <form id={formId} className="ad-cancel-form" aria-labelledby={`${formId}-heading`} onSubmit={cancel}>
        <h3 id={`${formId}-heading`} ref={heading} tabIndex={-1}>{refund?(vi?'Hủy đơn và yêu cầu hoàn tiền?':'Cancel and request a refund?'):uiText(request?'Request cancellation?':'Cancel this order?')}</h3>
        <p>{uiText(request?'Your payment has been received. The store must review your request before this order is cancelled.':'This will cancel your entire unpaid order and stop checkout. Your items will stay in your bag.')}</p>
        {request&&<p>{uiText(order.is_test?'This is a sandbox order. No real refund is due.':'If approved, your order will show Awaiting refund until the store confirms the refund separately.')}</p>}
        <label htmlFor={`${formId}-reason`}>{uiText("Reason for cancellation")}</label>
        <textarea id={`${formId}-reason`} value={reason} onChange={e=>setReason(e.target.value)} required minLength={3} maxLength={500} rows={2} disabled={busy} aria-describedby={error?`${formId}-error`:undefined}/>
        {refund&&<RefundAccount total={order.total} disabled={busy}/>}
        {error&&<p id={`${formId}-error`} className="error" role="alert">{uiText(error)}</p>}
        <div className="ad-cancel-buttons"><button type="button" className="ad-outline" disabled={busy} onClick={keepOrder}>{uiText("Keep order")}</button><button className="ad-primary" disabled={busy}>{refund&&!busy?(vi?'Gửi yêu cầu hoàn tiền':'Submit refund request'):uiText(busy?'Submitting…':request?'Send cancellation request':'Confirm cancellation')}</button></div>
      </form>}
  </section>
}
