export const SANDBOX_CHECKOUT_ACTION='https://pay-sandbox.sepay.vn/v1/checkout/init'
const LIVE_ACTION='https://pay.sepay.vn/v1/checkout/init'
const allowed=new Set(['order_amount','merchant','currency','operation','order_description','order_invoice_number','payment_method','success_url','error_url','cancel_url','signature','lang'])
const required=['order_amount','merchant','currency','operation','order_description','order_invoice_number','payment_method','success_url','error_url','cancel_url','signature']

// Only a server-issued, payable Sandbox order can leave the storefront.
// Keep input order intact: SePay verifies the signature of these fields.
export function sandboxCheckoutFields(payment,language='vi',live=false){
 const mode=live?'sepay_live':'sepay_sandbox'
 if(payment?.orderState!=='awaiting_payment'||payment.paymentMethod!==mode||payment.paymentMode!==mode||(live&&(payment.isTest!==false||payment.status!=='pending'))||(payment.status&&payment.status!=='pending')||payment.checkoutAction!==(live?LIVE_ACTION:SANDBOX_CHECKOUT_ACTION))throw Error('This order is not available for payment. Check My orders before trying again.')
 const fields=payment.checkoutFields
 if(!Array.isArray(fields)||fields.some(pair=>!Array.isArray(pair)||pair.length!==2||!pair.every(v=>typeof v==='string')||!allowed.has(pair[0])))throw Error('The payment form could not be verified. Your order is saved in My orders.')
 const values=new Map(fields)
 if(values.size!==fields.length||required.some(name=>!values.get(name))||values.get('currency')!=='VND'||values.get('operation')!=='PURCHASE'||values.get('payment_method')!=='BANK_TRANSFER'||!Number.isSafeInteger(payment.total)||payment.total<=0||Number(values.get('order_amount'))!==payment.total||values.get('order_invoice_number')!==payment.code)throw Error('The payment form could not be verified. Your order is saved in My orders.')
 for(const name of ['success_url','error_url','cancel_url']){
  const url=new URL(values.get(name))
  if(url.origin!=='https://sereine-bc0ac.web.app'||url.pathname!=='/payment-return'||url.searchParams.get('order_id')!==payment.orderId||url.searchParams.get('token')!==payment.token)throw Error('The payment return address could not be verified.')
 }
 // lang is not part of SePay's signed fields.
 return [...fields.filter(([name])=>name!=='lang'),['lang',language==='en'?'en':'vi']]
}

export function openSandboxCheckout(payment,language,doc=document,live=false){
 const fields=sandboxCheckoutFields(payment,language,live),form=doc.createElement('form')
 form.action=live?LIVE_ACTION:SANDBOX_CHECKOUT_ACTION;form.method='POST';form.target='_self';form.hidden=true
 for(const [name,value] of fields){const input=doc.createElement('input');input.type='hidden';input.name=name;input.value=value;form.appendChild(input)}
 doc.body.appendChild(form)
 try{form.submit()}finally{form.remove()}
}
