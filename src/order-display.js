export const orderFilters=[['all','All orders'],['confirmation','Awaiting confirmation'],['delivery','Awaiting delivery'],['delivered','Delivered'],['cancelled','Cancelled']]

export function normalizeOrderFilter(filter) {
  const aliases={pending:'confirmation',active:'delivery',closed:'cancelled'}
  const value=aliases[filter]||filter
  return orderFilters.some(([id])=>id===value)?value:'all'
}

export function isClosedOrder(order,now=Date.now()) {
  return ['cancelled','expired','failed'].includes(order.status)||['cancelled','expired'].includes(order.order_state)||order.fulfillment_status==='cancelled'||(order.status==='pending'&&['awaiting_details','ready_for_review','awaiting_payment'].includes(order.order_state)&&order.expires_at&&Date.parse(order.expires_at)<=now)
}

export function paymentStep(order,now=Date.now()) {
  if(order.commerce_version!==3||order.status!=='pending'||isClosedOrder(order,now)||order.cancellation_requested||['shipped','delivered'].includes(order.fulfillment_status))return null
  if(order.order_state==='ready_for_review')return 'review'
  if(order.order_state==='awaiting_payment'&&(order.payment_method==='sepay_sandbox'||(order.payment_method==='sepay_live'&&order.payment_mode==='sepay_live'&&order.is_test===false)))return 'pay'
  return null
}

export function hasStoreConfirmation(order) {
  return order.customer_cancellation_locked===true||['processing','shipped','delivered'].includes(order.fulfillment_status)
}

export function canCancelOrder(order,now=Date.now()) {
  return order.commerce_version===3&&order.customer_cancellation_locked===false&&!order.cancellation_requested&&!isClosedOrder(order,now)&&!hasStoreConfirmation(order)&&
    order.status==='pending'&&['unconfirmed','on_hold'].includes(order.fulfillment_status)&&
    ['awaiting_details','ready_for_review','awaiting_payment','confirmed'].includes(order.order_state)
}

export function canRequestCancellation(order,now=Date.now()) {
  return order.commerce_version===3&&order.status==='paid'&&order.order_state==='confirmed'&&!order.cancellation_requested&&
    !isClosedOrder(order,now)&&['unconfirmed','processing','on_hold'].includes(order.fulfillment_status)
}

export function matchesOrderFilter(order,filter,now=Date.now()) {
  filter=normalizeOrderFilter(filter)
  if(filter==='all')return true
  if(filter==='cancelled')return order.status==='cancelled'||order.order_state==='cancelled'||order.fulfillment_status==='cancelled'
  // Expiry or a failed payment does not by itself mean the order was cancelled.
  if(isClosedOrder(order,now))return false
  if(filter==='delivered')return !isClosedOrder(order,now)&&order.fulfillment_status==='delivered'
  if(order.fulfillment_status==='delivered')return false
  // Payment alone is not the store's delivery confirmation.
  const awaitingDelivery=hasStoreConfirmation(order)
  return filter==='delivery'?awaitingDelivery:!awaitingDelivery
}
