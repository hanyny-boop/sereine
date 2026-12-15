const CHECKOUT='https://pay-sandbox.sepay.vn/v1/checkout/init'
const API='https://pgapi-sandbox.sepay.vn'
export function gatewaySettings(live=false){
 if(live){
  const merchant=Deno.env.get('SEPAY_LIVE_MERCHANT_ID'),secret=Deno.env.get('SEPAY_LIVE_SECRET_KEY')
  if(!merchant||!secret||merchant===Deno.env.get('SEPAY_PG_MERCHANT_ID')||secret===Deno.env.get('SEPAY_PG_SECRET_KEY'))throw Error('Live payment configuration is unavailable')
  return {merchant,secret}
 }
 const merchant=Deno.env.get('SEPAY_PG_MERCHANT_ID'),secret=Deno.env.get('SEPAY_PG_SECRET_KEY')
 if(Deno.env.get('SEPAY_PG_ENV')!=='sandbox'||!merchant||!secret)throw Error('Sandbox payment configuration is unavailable')
 return {merchant,secret}
}
export async function sandboxForm(order:{orderId:string,token:string,code:string,total:number,paymentMode?:string,paymentMethod?:string,isTest?:boolean,status?:string,orderState?:string}){
 const live=order.paymentMode==='sepay_live'
 if(live&&(order.isTest!==false||order.paymentMethod!=='sepay_live'||order.status!=='pending'||order.orderState!=='awaiting_payment'||!Number.isSafeInteger(order.total)||order.total<=0||!/^SR[A-F0-9]{12}$/.test(order.code)))throw Error('Invalid live order')
 const {merchant,secret}=gatewaySettings(live)
 const base='https://sereine-bc0ac.web.app'
 const returnUrl=`${base}/payment-return?order_id=${encodeURIComponent(order.orderId)}&token=${encodeURIComponent(order.token)}`
 const fields:[string,string][]=[['order_amount',String(order.total)],['merchant',merchant],['currency','VND'],['operation','PURCHASE'],['order_description',live?`SEREINE ${order.code}`:`Sereine sandbox order ${order.code}`],['order_invoice_number',order.code],['payment_method','BANK_TRANSFER'],['success_url',returnUrl+'&result=success'],['error_url',returnUrl+'&result=error'],['cancel_url',returnUrl+'&result=cancel']]
 const encoder=new TextEncoder(),key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const signature=await crypto.subtle.sign('HMAC',key,encoder.encode(fields.map(([key,value])=>`${key}=${value}`).join(',')))
 fields.push(['signature',btoa(String.fromCharCode(...new Uint8Array(signature)))])
 return {paymentMode:live?'sepay_live':'sepay_sandbox',checkoutAction:live?'https://pay.sepay.vn/v1/checkout/init':CHECKOUT,checkoutFields:fields}
}
export async function reconcileSandbox(db:any,order:{id:string,payment_code:string,total:number,status:string,payment_mode:string,is_test?:boolean,payment_method?:string},ipn=false){
 const live=order.payment_mode==='sepay_live'
 if(live&&(order.is_test!==false||order.payment_method!=='sepay_live'))throw Error('Payment environment mismatch')
 if((!live&&order.payment_mode!=='sepay_sandbox')||!['pending','expired','cancelled','failed'].includes(order.status))return order.status
 const {merchant,secret}=gatewaySettings(live)
 const api=live?'https://pgapi.sepay.vn':API
 const response=await fetch(`${api}/v1/order?per_page=5&q=${encodeURIComponent(order.payment_code)}`,{redirect:'error',headers:{Authorization:'Basic '+btoa(merchant+':'+secret),Accept:'application/json'},signal:AbortSignal.timeout(10000)})
 if(!response.ok)throw Error('Payment provider status unavailable')
 const payload=await response.json(),remote=Array.isArray(payload.data)?payload.data.find((o:any)=>o.order_invoice_number===order.payment_code):null
 if(live&&ipn&&remote?.order_status!=='CAPTURED')throw Error('Capture not yet verified')
 if(!remote)return order.status
 if(live&&(!remote.order_id||!Number.isSafeInteger(order.total)||order.total<=0))throw Error('Invalid provider order')
 if(remote.order_currency!=='VND'||Number(remote.order_amount)!==Number(order.total))throw Error('Payment amount did not match the order')
 if(['CAPTURED','CANCELLED','CANCELED'].includes(remote.order_status)){
  const {data,error}=await db.rpc(live?'settle_live_order':'settle_sandbox_order',{p_id:order.id,p_total:Number(remote.order_amount),p_event:(live?'sepay-live:'+remote.order_id:'sepay-sandbox:'+String(remote.id||remote.order_id))+':'+remote.order_status,p_state:remote.order_status==='CAPTURED'?'paid':'cancelled',p_payload:{provider:order.payment_mode,order_id:remote.order_id,invoice:order.payment_code,amount:Number(remote.order_amount),status:remote.order_status}})
  if(error)throw Error('Payment status could not be saved')
  return data
 }
 return order.status
}
