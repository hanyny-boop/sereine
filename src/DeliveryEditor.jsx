import {checkpoints} from './Shipment'
import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useState} from 'react'
export const deliveryLabels={unconfirmed:'Not yet confirmed',processing:'Confirmed · Preparing your order',shipped:'Shipped',delivered:'Delivered',on_hold:'On hold'}
export default function DeliveryEditor({order,onSave,busy}) {const vi=useLanguage()==='vi'
  const [form,setForm]=useState({id:order.id,revision:order.revision||0,fulfillment_status:order.fulfillment_status||'unconfirmed',shipping_carrier:order.shipping_carrier||'',tracking_number:order.tracking_number||''})
  return <details className="delivery-editor"><summary>{uiText("Delivery status")}{": "}{uiText(deliveryLabels[order.fulfillment_status]||'Not yet confirmed')}</summary>
    <form onSubmit={e=>{e.preventDefault();onSave('update-delivery',{...form,checkpoint:form.fulfillment_status==='shipped'?form.checkpoint||'':'',location:form.location?.trim()||''})}}>
      <p className="delivery-help">{uiText(order.payment_mode==='sepay_sandbox'?'Test order: delivery changes are simulated.':'Payment is verified separately. This form updates delivery only.')}</p>{order.status!=='paid'&&!(order.payment_method==='cod_sandbox'&&order.order_state==='confirmed')&&<p className="delivery-help">{uiText("Payment must be received before confirming, shipping or completing this order.")}</p>}
      <p className="delivery-help" hidden={!order.cancellation_requested}>{uiText("Resolve the cancellation request before updating delivery.")}</p><label>{uiText("Delivery status")}<select disabled={busy||order.cancellation_requested} value={form.fulfillment_status} onChange={e=>setForm({...form,fulfillment_status:e.target.value})}>{Object.entries(deliveryLabels).map(([key,label])=><option key={key} value={key} disabled={order.status!=='paid'&&!(order.payment_method==='cod_sandbox'&&order.order_state==='confirmed')&&['processing','shipped','delivered'].includes(key)}>{uiText(label)}</option>)}</select></label>
      <label>{uiText("Carrier (optional)")}<input maxLength={100} value={form.shipping_carrier} onChange={e=>setForm({...form,shipping_carrier:e.target.value})}/></label>
      <label>{uiText("Tracking number (optional)")}<input maxLength={100} value={form.tracking_number} onChange={e=>setForm({...form,tracking_number:e.target.value})}/></label>
      {order.shipping_method!=='pickup'&&<>
       {form.fulfillment_status==='shipped'&&<label>{vi?'Mốc vận chuyển':'Shipment checkpoint'}<select value={form.checkpoint||''} onChange={e=>setForm({...form,checkpoint:e.target.value})}><option value="">{vi?'Đang vận chuyển':'In transit'}</option>{Object.entries(checkpoints).map(([id,names])=><option value={id} key={id}>{names[vi?0:1]}</option>)}</select></label>}
       <label>{vi?'Địa điểm hiển thị cho khách (không bắt buộc)':'Public checkpoint location (optional)'}<input maxLength={120} value={form.location||''} onChange={e=>setForm({...form,location:e.target.value})}/></label>
      </>}
      <button type="submit"  disabled={busy||order.cancellation_requested}>{uiText("Save delivery update")}</button>
    </form>
  </details>
}
