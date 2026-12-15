import {queueOrderReceipt} from '../_shared/receipt-mail.ts'
import {reconcileSandbox,sandboxForm} from '../_shared/payment-gateway.ts'
import {dbClient,responses} from '../_shared/commerce.ts'
Deno.serve(async req=>{
 const {json,preflight}=responses(req);if(preflight)return preflight
 if(req.method!=='GET')return json({},405)
 const params=new URL(req.url).searchParams,id=params.get('id'),token=params.get('token');if(!id||!token)return json({},400)
 const db=dbClient();const {error:expiryError}=await db.rpc('expire_commerce_orders');if(expiryError)return json({error:'Payment deadline could not be checked'},503)
 const {data:order,error}=await db.from('orders').select('id,status,total,payment_code,payment_mode,is_test,commerce_version,order_state,payment_method,shipping_fee,expires_at,revision').eq('id',id).eq('payment_token',token).maybeSingle()
 if(error)return json({error:'Payment status unavailable'},503);if(!order)return json({},404)
 try{
  if(order.commerce_version!==3||['awaiting_payment','expired','cancelled'].includes(order.order_state))await reconcileSandbox(db,order)
  const statusColumns='status,order_state,expires_at,revision,cancellation_requested,cancellation_reason,refund_status,fulfillment_status,customer_cancellation_locked,commerce_version,is_test'
  let read=await db.from('orders').select(statusColumns+',checkout_source').eq('id',id).single()
  // Older databases can serve payments before the quick-purchase migration is applied.
  if(read.error?.code==='42703')read=await db.from('orders').select(statusColumns).eq('id',id).single()
  if(read.error)throw read.error
  const latest=read.data
  if(latest.status==='paid'&&latest.order_state!=='payment_review')await queueOrderReceipt(db,id)
  const form=latest.status==='pending'&&order.payment_mode==='sepay_sandbox'&&order.payment_method==='sepay_sandbox'&&(order.commerce_version!==3||latest.order_state==='awaiting_payment')?await sandboxForm({orderId:order.id,token,code:order.payment_code,total:order.total}):{}
  return json({serverTime:new Date().toISOString(),cancellationRequested:latest.cancellation_requested,cancellationReason:latest.cancellation_reason,refundStatus:latest.refund_status,fulfillmentStatus:latest.fulfillment_status,customerCancellationLocked:latest.customer_cancellation_locked,commerceVersion:latest.commerce_version,isTest:latest.is_test,checkoutSource:latest.checkout_source,status:latest.status,orderState:latest.order_state,expiresAt:latest.expires_at,revision:latest.revision,total:order.total,shippingFee:order.shipping_fee,code:order.payment_code,paymentMode:order.payment_mode,paymentMethod:order.payment_method,...form})
 }catch{return json({error:'Payment status could not be verified. Please try again.'},503)}
})
