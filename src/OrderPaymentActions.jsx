import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useEffect,useRef,useState} from 'react'
import {ArrowRight} from 'lucide-react'
import {orderAction} from './order-api'
import {paymentSnapshot} from './payment-cart'
import {openSandboxCheckout} from './sandbox-checkout'
import {paymentStep} from './order-display'
import {OrderTotals} from './Promotions'

export default function OrderPaymentActions({order,supabase,onChanged}) {const language=useLanguage();
  const sending=useRef(false),heading=useRef(null),trigger=useRef(null)
  const [busy,setBusy]=useState(false),[review,setReview]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const real=order.payment_mode==='sepay_live'
  const step=paymentStep(order)
  useEffect(()=>{if(review)heading.current?.focus()},[review])
  useEffect(()=>{setReview(null);setError('');setNotice('')},[order.id,order.revision,order.order_state,order.status])
  async function act(action) {
    if(sending.current)return
    if(real&&action!=='review'&&!window.confirm((language==='vi'?'Thanh toán tiền thật qua SePay. Không có nhân viên đến lấy hàng. Tiếp tục? ':'Real SePay payment. No courier will be dispatched. Continue? ')+Number(review?.finalTotal??order.total).toLocaleString('vi-VN')+' ₫'))return
    sending.current=true;setBusy(true);setError('');setNotice('')
    try {
      const data=await orderAction(supabase,order.id,action,{revision:order.revision,livePayment:real&&action!=='review',...(action==='accept'?{fingerprint:review?.fingerprint}:{})})
      if(action==='review'||data?.code==='PRICE_CHANGED') {
        if(!data?.quote)throw Error('The total could not be checked. Please try again.')
        setReview(data.quote)
        if(data.code)setError('The total has changed. Please review it before continuing.')
        return
      }
      if(data?.orderState==='awaiting_payment'&&data.paymentMethod===(real?'sepay_live':'sepay_sandbox')&&data.orderId&&data.token) {
        const snapshot=paymentSnapshot(data,order.order_items)
        try{sessionStorage.setItem(`sereine:payment:${data.orderId}`,JSON.stringify(snapshot))}catch{}
        openSandboxCheckout(data,language,document,real)
      } else {
        setReview(null)
        setNotice(data?.orderState==='confirmed'?'Your order is confirmed.':'Your order status has changed. Refreshing the latest details…')
      }
      onChanged?.()
    } catch(e) {setError(e.message)} finally {sending.current=false;setBusy(false)}
  }
  if(!step)return null
  return <section className="ad-payment-next" aria-label={uiText("Next step for this order")}>
    <div className="ad-payment-prompt"><div><strong>{uiText(step==='review'?'Your order total is ready.':'Ready to complete your order.')}</strong><p>{uiText(step==='review'?'Review products, delivery charges and the final total.':'Continue the payment for this order.')} <span>{real?(language==="vi"?"SePay · Thanh toán thật":"SePay · Real payment"):uiText("Sandbox · test order")}</span></p></div><button ref={trigger} className="button dark" disabled={busy} onClick={()=>act(step==='review'?'review':'read')}>{uiText(busy?'Checking order…':step==='review'?'Review total':'Continue payment')} <ArrowRight size={16}/></button></div>
    {review&&<div className="ad-payment-review"><h3 ref={heading} tabIndex={-1}>{uiText("Review the final total")}</h3><OrderTotals pricing={review}/><p>{uiText(review.readyToPay?'Availability and current prices are checked again when you continue.':'The store still needs to confirm availability or delivery. Payment is not available yet.')}</p><div className="order-action-buttons"><button className="button dark" disabled={busy||!review.readyToPay} onClick={()=>act('accept')}>{uiText(busy?'Checking order…':order.payment_method==='cod_sandbox'?'Confirm test order':'Approve total & continue')}</button><button disabled={busy} onClick={()=>{setReview(null);trigger.current?.focus()}}>{uiText("Close total")}</button></div></div>}
    {error&&<p className="error" role="alert">{uiText(error)}</p>}{notice&&<p role="status">{uiText(notice)}</p>}
  </section>
}
