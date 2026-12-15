export async function orderAction(client,id,action,record={}){
 const {data,error}=await client.functions.invoke('order-actions',{body:{id,action,record}})
 if(error){let result;try{result=await error.context?.clone().json()}catch{}if(result?.code==='PRICE_CHANGED')return result;throw Error(result?.error||'Your order could not be updated. Please try again.')}
 return data
}
// SePay's return URL records the customer's intent. Only the signed-in
// order owner can cancel, and the server checks the current order revision.
export async function cancelReturnedSandboxOrder(client, id, payment) {
 if(payment.status!== 'pending'||payment.orderState!=='awaiting_payment'||
    payment.paymentMode!=='sepay_sandbox'||payment.paymentMethod!=='sepay_sandbox'||
    payment.commerceVersion!==3||!payment.isTest||!Number.isInteger(payment.revision)) return null
 const result=await orderAction(client,id,'cancel',{
  revision:payment.revision,reason:'Customer cancelled payment at SePay.',
 })
 if(result?.orderState!=='cancelled'||result.status!=='cancelled'){
  throw Error('Cancellation could not be confirmed. Check your order history or try again.')
 }
 return result
}
export function checkoutDraftKey(userId){return `sereine:checkout-draft:${userId}`}
export function readCheckoutDraft(userId,fallback){try{return {...fallback,...JSON.parse(sessionStorage.getItem(checkoutDraftKey(userId))||'null')}}catch{return fallback}}
export function writeCheckoutDraft(userId,draft){try{sessionStorage.setItem(checkoutDraftKey(userId),JSON.stringify(draft))}catch{}}
export function checkoutRequestId(userId,payload){
 const key=`sereine:checkout-request:${userId}`,signature=JSON.stringify(payload)
 try{const previous=JSON.parse(sessionStorage.getItem(key)||'null');if(previous?.signature===signature)return previous.id;const id=crypto.randomUUID();sessionStorage.setItem(key,JSON.stringify({signature,id}));return id}catch{return crypto.randomUUID()}
}
