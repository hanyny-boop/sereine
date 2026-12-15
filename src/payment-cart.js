import {cartAfterPayment} from './commerce-utils.js'

const clearedInMemory = new Set()
const read = (storage, key) => {try{return JSON.parse(storage?.getItem(key)||'null')}catch{return null}}
const validItems = items => Array.isArray(items) && items.length > 0 && items.every(item =>
  Number.isSafeInteger(Number(item.product_id)) && Number(item.product_id) > 0 &&
  Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0)
const snapshotItems = (snapshot,id) => snapshot && (!snapshot.orderId || snapshot.orderId===id) && validItems(snapshot.items) ? snapshot.items : null

export function hasPaymentSnapshot(session, id) {
  return Boolean(snapshotItems(read(session,`sereine:payment:${id}`),id))
}

export function paymentSnapshot(order, items) {
  return {...order, items:(items||[]).map(({product_id,quantity})=>({product_id,quantity}))}
}

// A payment response is trusted only after payment-status or the owner's order history verifies it.
export async function syncPaidOrderCart({orderId,payment,snapshot,storage,session,loadItems,setCart,isCurrent=()=>true}) {
  if(!orderId || payment?.status!=='paid' || ['payment_review','cancelled','expired'].includes(payment.orderState))return false
  const key=`sereine:payment-cleared:${orderId}`
  if(payment.checkoutSource==='buy_now'){try{storage?.setItem(key,'yes')}catch{};clearedInMemory.add(orderId);return false}
  const handled=()=>{try{return clearedInMemory.has(orderId)||storage?.getItem(key)==='yes'}catch{return clearedInMemory.has(orderId)}}
  if(handled())return false
  // My Orders may provide navigation state without items; fall back to the saved checkout independently.
  let items=snapshotItems(snapshot,orderId)||snapshotItems(read(session,`sereine:payment:${orderId}`),orderId)
  if(!items && loadItems)items=await loadItems()
  if(!isCurrent()||handled())return false
  if(!validItems(items))throw Error('Payment is confirmed, but your bag could not be updated. Please check again.')
  if(setCart(current=>cartAfterPayment(current,items))===false)return false
  clearedInMemory.add(orderId)
  try{storage?.setItem(key,'yes')}catch{}
  return true
}
