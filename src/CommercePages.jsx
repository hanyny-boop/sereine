import {translate as uiText,useLanguage,localeTag} from './i18n'
import OrderReceipt from './OrderReceipt'
import {selectedCart,writePurchaseIntent} from './purchase-selection'
import React, {useEffect, useRef, useState} from 'react'
import {Link, useLocation, useNavigate, useSearchParams} from 'react-router-dom'
import {ArrowRight, Minus, Plus, Trash2} from 'lucide-react'
import {canBuy, vnd} from './catalog'
import {ProductImage, ProductLink} from './ProductPreview'
import {SHIPPING_NOTE} from './commerce-utils'
import OrderCancellation from './OrderCancellation'
import {paymentTimeLeft} from './payment-deadline'
import {cancelReturnedSandboxOrder} from './order-api'
import {syncPaidOrderCart} from './payment-cart'
import {Price,OrderTotals,usePromotion} from './Promotions'
import {cartPricing,promotionActive} from './promotion-rules'
import useCheckoutPricing from './useCheckoutPricing'
import {checkoutRequest} from './checkout-api'
import EmptyCollection, {ProductRecommendations} from './EmptyCollection'

export function CartPage({app, ProductCard}) {useLanguage();
  const {products, cart, setQty, setCart, catalogLoading} = app
  const navigate=useNavigate(),{excluded=[],setExcluded}=app,[selectionError,setSelectionError]=useState('')
  const [removed, setRemoved] = useState(null)
  const items = Object.entries(cart).map(([id, qty]) => ({id:Number(id), p:products.find(p=>p.id===Number(id)), qty}))
  const available = items.filter(({p})=>canBuy(p))
  const selected=available.filter(x=>!excluded.includes(x.id))
  const {config,now}=usePromotion()
  const pricing=cartPricing(selected.map(({p,qty})=>({product:p,quantity:qty})),config,now)
  const wasActive=useRef(promotionActive(config,now)),[offerEnded,setOfferEnded]=useState(false)
  useEffect(()=>{const active=promotionActive(config,now);if(wasActive.current&&!active)setOfferEnded(true);wasActive.current=active},[config,now])
  const remove = item => {setRemoved(item);setQty(item.id,0)}
  return <main className="section page-start cart-page">
    <span className="eyebrow">{uiText("YOUR SELECTION")}</span><h1 className="page-title">{uiText("Shopping ")}<em>{uiText("bag.")}</em></h1>
    {offerEnded&&<p className="sr-price-update" role="alert">{uiText("The promotion has ended. Your bag has been updated to the current prices. Please review the total before checkout.")}</p>}
    {removed&&<div className="undo-banner" role="status"><span>{removed.p?.name||uiText('Item')}{uiText(" removed.")}</span><button onClick={()=>{setCart(current=>({...current,[removed.id]:Math.min(99,(current[removed.id]||0)+removed.qty)}));setRemoved(null)}}>{uiText("Undo")}</button></div>}
    {catalogLoading||app.cartReady===false?<p role="status">{uiText("Loading your bag…")}</p>:!items.length?<EmptyCollection products={products} wish={app.wish} ProductCard={ProductCard}/>:<div className="cart-layout">
      <div className="cart-items"><label className="cart-select-all"><input type="checkbox" checked={available.length>0&&selected.length===available.length} onChange={e=>setExcluded(e.target.checked?[]:available.map(x=>x.id))}/>{uiText(" Select all available pieces (")}{uiText(selected.length)}/{uiText(available.length)})</label>{items.map(item=>{const {id,p,qty}=item;return <article className="cart-select-row" key={id}><label className="cart-select-piece"><input type="checkbox" aria-label={uiText(`Select ${p?.name||id} for checkout`)} disabled={!canBuy(p)} checked={canBuy(p)&&!excluded.includes(id)} onChange={e=>setExcluded(v=>e.target.checked?v.filter(n=>n!==id):[...v,id])}/><span className="sr-only">{uiText("Select piece")}</span></label>
        {p?<ProductLink className="cart-product-image" to={`/product/${p.slug}`}><ProductImage product={p}/></ProductLink>:<div className="unavailable-image">{uiText("Unavailable")}</div>}
        <div className="cart-product-content">{p?<ProductLink className="cart-name" to={`/product/${p.slug}`}>{p.name}</ProductLink>:<strong>{uiText("Product #")}{uiText(id)}</strong>}
          <p>{uiText(p?.typeLabel||'This piece is no longer available.')}</p>
          {p?<Price product={p}/>:<strong>—</strong>}
          {!canBuy(p)&&<p className="field-error">{uiText("Unavailable · excluded from the subtotal.")}</p>}
          <div className="cart-item-actions"><div className="quantity">
            <button disabled={qty<=1||!canBuy(p)} aria-label={uiText(`Decrease quantity of ${p?.name||id}`)} onClick={()=>setQty(id,qty-1)}><Minus size={16}/></button>
            <output aria-label={uiText("Quantity")} aria-live="polite">{uiText(qty)}</output>
            <button disabled={qty>=99||!canBuy(p)} aria-label={uiText(`Increase quantity of ${p?.name||id}`)} onClick={()=>setQty(id,qty+1)}><Plus size={16}/></button>
          </div><button className="remove-item" onClick={()=>remove(item)} aria-label={uiText(`Remove ${p?.name||'item'} from bag`)}><Trash2 size={16}/>{uiText(" Remove")}</button></div>
        </div><strong>{uiText(canBuy(p)?vnd((cartPricing([{product:p,quantity:qty}],config,now).total)):'—')}</strong>
      </article>})}<Link className="text-link" to="/shop">{uiText("← Continue shopping")}</Link></div>
      <aside className="summary"><span className="eyebrow">{uiText("YOUR ORDER")}</span><h2>{uiText("Order summary")}</h2>
        <p>{uiText(selected.reduce((n,x)=>n+x.qty,0))}{uiText(" pieces")}</p>
        <OrderTotals pricing={pricing}/>
        <p className="shipping-note">{uiText(SHIPPING_NOTE)}</p>
        <button className="button dark" disabled={!selected.length} onClick={()=>{try{navigate(writePurchaseIntent(sessionStorage,Object.fromEntries(selected.map(x=>[x.id,x.qty])),'cart',app.cartOwner))}catch(e){setSelectionError(e.message)}}}>{uiText("Checkout selected (")}{uiText(selected.length)}) <ArrowRight size={18}/></button>{selectionError&&<p role="alert">{uiText(selectionError)}</p>}
        <Link className="text-link" to="/delivery-returns">{uiText("Delivery & returns information")}</Link>
      </aside>
    </div>}
    {!catalogLoading && items.length > 0 && <ProductRecommendations products={products} wish={app.wish} cart={cart} populated ProductCard={ProductCard}/>}
  </main>
}

export {default as CheckoutPage} from './Checkout'

export function PaymentPage({app}) {useLanguage();
  const [params]=useSearchParams(),location=useLocation()
  const {supabase,setCart,setNotice,authReady=true,user}=app,id=params.get('order_id'),token=params.get('token')
  const cancelReturn=params.get('result')==='cancel'
  const cancelledOrdersUrl=`/account?section=orders&status=cancelled&order=${encodeURIComponent(id||'')}`
  const [status,setStatus]=useState('checking'),[error,setError]=useState(''),[revision,setRevision]=useState(0)
  const [clockOffset,setClockOffset]=useState(0)
  const [payment,setPayment]=useState(()=>{try{return location.state||JSON.parse(sessionStorage.getItem(`sereine:payment:${id}`))}catch{return location.state}})
  useEffect(()=>{
    if(!supabase||!id||!token){setStatus('unknown');return}
    if(cancelReturn&&!authReady)return
    setStatus('checking')
    let live=true,timer,failures=0
    async function check(){
      try {
        const {data,error:failure}=await supabase.functions.invoke(`payment-status?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`,{method:'GET'})
        if(!live)return
        if(failure||!data?.status)throw Error('We could not check your payment. Please retry or check your order history before paying again.')
        if(cancelReturn&&data.status==='pending'&&data.orderState==='awaiting_payment'){
          if(!user){
            setPayment(previous=>({...previous,...data}));setStatus(data.status);setError('')
            return
          }
          try {
            const cancelled=await cancelReturnedSandboxOrder(supabase,id,data)
            if(!live)return
            if(cancelled){
              setPayment(previous=>({...previous,...data,...cancelled}))
              setStatus(cancelled.status);setError('')
              return
            }
          }catch(e){
            if(!live)return
            setPayment(previous=>({...previous,...data}));setStatus('unknown');setError(e.message)
            return
          }
        }
        setPayment(previous=>({...previous,...data}));setStatus(data.status);setError('');failures=0
        if(data.serverTime)setClockOffset(Date.parse(data.serverTime)-Date.now())
        if(data.status==='paid'&&data.orderState!=='payment_review'){
          try {
            const {data:ownedOrder,error:ownerError}=app.user?.id?await supabase.from('orders').select('id').eq('id',id).eq('user_id',app.user.id).maybeSingle():{data:null,error:null}
            if(ownerError)throw Error('Payment is confirmed, but your bag could not be updated. Please check again.')
            if(!ownedOrder||!live)return
            const cleared=await syncPaidOrderCart({orderId:id,payment:data,snapshot:location.state,storage:localStorage,session:sessionStorage,setCart,isCurrent:()=>live,
              loadItems:async()=>{const {data:order,error}=await supabase.from('orders').select('order_items(product_id,quantity)').eq('id',id).maybeSingle();if(error)throw Error('Payment is confirmed, but your bag could not be updated. Please check again.');return order?.order_items}
            })
            if(cleared&&live)setNotice(data.paymentMode==='sepay_sandbox'?'Sandbox payment verified':'Payment received')
          }catch(e){if(live)setError(e.message)}
          return
        }
        if(['cancelled','failed','expired'].includes(data.status)||['awaiting_details','ready_for_review','confirmed','payment_review'].includes(data.orderState))return
      }catch(e){if(!live)return;setError(e.message);failures++;if(failures>=3){setStatus('unknown');return}}
      timer=setTimeout(check,4000)
    }
    check();return()=>{live=false;clearTimeout(timer)}
  },[id,token,supabase,revision,cancelReturn,authReady,user?.id])
  const closed=payment?.orderState==='cancelled'||status==='cancelled'||status==='expired'
  const pending=status==='pending'&&payment?.orderState==='awaiting_payment'&&!closed
  const timedOut=paymentTimeLeft(payment?.expiresAt,Date.now()+clockOffset)===0
  const refresh=()=>{setRevision(n=>n+1)}
  const cancellationOrder={id,commerce_version:payment?.commerceVersion,status,order_state:payment?.orderState,
    payment_mode:payment?.paymentMode,total:payment?.total,refund_status:payment?.refundStatus,payment_method:payment?.paymentMethod,fulfillment_status:payment?.fulfillmentStatus,customer_cancellation_locked:payment?.customerCancellationLocked,
    cancellation_requested:payment?.cancellationRequested,revision:payment?.revision,is_test:payment?.isTest,
    expires_at:payment?.expiresAt}
  return <main className="section page-start payment-result"><span className="eyebrow">{uiText("YOUR ORDER")}</span>
    <h1 className="page-title">{uiText(payment?.orderState==='payment_review'?'Payment needs review.':closed?'Order cancelled.':payment?.cancellationRequested?'Cancellation requested.':['awaiting_details','ready_for_review','confirmed'].includes(payment?.orderState)&&status!=='paid'?'Your order is saved.':status==='paid'?(payment?.paymentMode==='sepay_sandbox'?'Test payment complete.':'Thank you.'):pending?'Complete your payment.':'Payment update.')}</h1>
    {['awaiting_details','ready_for_review'].includes(payment?.orderState)&&<div className="commerce-note" role="status"><strong>{uiText(payment.isTest?"Your test order has been saved.":"Your order is saved.")}</strong><p>{uiText("Follow availability and delivery updates in your account. You will review the complete total before payment.")}</p></div>}{payment?.paymentMethod==='cod_sandbox'&&payment?.orderState==='confirmed'&&<p className="commerce-note">{uiText("Your COD test order is confirmed. Payment and delivery will be tracked separately in your account.")}</p>}{payment?.orderState==='payment_review'&&<p className="commerce-note" role="alert">{uiText("Payment arrived after the order closed. The store must review it; no delivery will proceed automatically.")}</p>}{id&&<p className="order-reference">{uiText("Order: ")}{uiText(payment?.code||id)}</p>}
    {status==='paid'&&!closed&&payment?.orderState!=='payment_review'&&<p role="status">{uiText(payment?.paymentMode==='sepay_sandbox'?'Your simulated payment has been verified. No real payment or delivery is due.':'Your payment has been confirmed. Thank you for choosing Sereine.')}</p>}
    {payment?.paymentMode==='sepay_sandbox'&&<p className="sandbox-notice">{uiText("SePay Sandbox · Test payment only. No real money is transferred.")}</p>}
    {payment?.checkoutAction==='https://pay-sandbox.sepay.vn/v1/checkout/init'&&Array.isArray(payment.checkoutFields)&&pending&&!cancelReturn&&!timedOut&&<form className="sandbox-checkout" action={payment.checkoutAction} method="POST">{payment.checkoutFields.map(([name,value])=><input type="hidden" key={name} name={name} value={value}/>)}<strong>{uiText(vnd(payment.total))}</strong><p>{uiText("Complete a simulated payment on SePay, then return here to see the verified result.")}</p><button className="button dark" type="submit">{uiText("Continue payment")}<ArrowRight size={18}/></button></form>}
    {cancelReturn&&status==='checking'&&<p role="status">{uiText("Confirming order cancellation…")}</p>}
    {cancelReturn&&pending&&!user&&<Link className="button dark" to={`/login?next=${encodeURIComponent(location.pathname+location.search)}`}>{uiText("Sign in to finish cancelling this order")}</Link>}
    {cancelReturn&&pending&&user&&<p>{uiText("Check your order history to finish cancelling this order.")}</p>}
    {params.get('result')==='error'&&pending&&<p>{uiText(payment?.paymentMode==="sepay_live"?"Check your order history before paying again.":"The sandbox payment was not completed. Please try again.")}</p>}
    {pending&&!cancelReturn&&<p role="status">{uiText(payment?.paymentMode==="sepay_live"?"Verifying payment…":"Waiting for SePay to verify the test payment…")}</p>}
    {closed&&<p role="status">{uiText(payment?.cancellationReason==='payment_timeout'?'Your payment deadline passed. This unpaid order was automatically cancelled.':'This order has been cancelled.')} {uiText(status!=='paid'&&'Your items remain in your bag.')} {uiText(payment?.refundStatus==='pending'?'Your payment remains recorded. Awaiting refund confirmation from the store.':payment?.refundStatus==='refunded'?'The store has confirmed your refund.':status==='paid'&&payment?.isTest?'This is a sandbox order; no real refund is due.':'')}</p>}
    {status==='failed'&&<p role="alert">{uiText("Payment was unsuccessful. Check your order history before trying again.")}</p>}
    {closed&&<Link className="text-link" to="/cart">{uiText("Return to bag ↗")}</Link>}
    {!closed&&(!cancelReturn||payment?.paymentMode==='sepay_live')&&status!=='checking'&&<OrderCancellation order={cancellationOrder} supabase={supabase} onChanged={refresh} onNotice={setNotice}/>}

    {(error||status==='unknown')&&<div role="alert"><p>{uiText(error||'Payment status is unavailable. Check your order history before paying again.')}</p><button className="button dark" onClick={()=>{setStatus('checking');setRevision(n=>n+1)}}>{uiText("Check again")}</button></div>}
    {payment?.customer&&<section className="delivery-summary"><h2>{uiText("Delivery details")}</h2><p>{payment.customer.name} · {payment.customer.phone}</p><p>{payment.customer.address}</p><p>{uiText(SHIPPING_NOTE)}</p></section>}
    <OrderReceipt key={id} supabase={supabase} orderId={id} paid={status==='paid'&&payment?.orderState!=='payment_review'} standalone/>{status!=='paid'&&<div className="result-actions"><Link className="button dark" to={closed?cancelledOrdersUrl:"/account?section=orders"}>{uiText(closed?"View cancelled order":"View order history")}</Link><Link className="text-link" to="/">{uiText("Back to home")}</Link></div>}
  </main>
}
