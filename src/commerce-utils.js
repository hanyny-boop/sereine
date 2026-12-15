export const SHIPPING_NOTE = 'Free delivery within Ho Chi Minh City. For other destinations, delivery charges and timing are confirmed before payment.'
export function validateCustomer(form, international=false) {
  const errors = {}
  if (!form.name?.trim() || form.name.trim().length < 2) errors.name = 'Enter your full name (at least 2 characters).'
  const phone = (form.phone || '').replace(/[\s().-]/g, '')
  if (!(international ? /^\+[1-9]\d{6,14}$/ : /^(?:0|\+84)[1-9]\d{8}$/).test(phone)) errors.phone = international ? 'Include a valid country code and phone number, e.g. +1 202 555 0123.' : 'Enter a Vietnamese phone number, e.g. 0912 345 678 or +84 912 345 678.'
  if ((form.email || '').trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address.'
  if (!form.address?.trim() || form.address.trim().length < 12) errors.address = 'Include the house number, street, ward and city/province.'
  return errors
}
export function cartAfterPayment(cart, purchased) {
  const next = {...cart}
  for (const item of purchased || []) {
    const id = item.product_id
    const remaining = Number(next[id] || 0) - Number(item.quantity || 0)
    if (remaining > 0) next[id] = remaining
    else delete next[id]
  }
  return next
}
export function normalizeCart(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value)
    .filter(([id, qty]) => /^\d+$/.test(id) && Number.isInteger(qty) && qty > 0)
    .map(([id, qty]) => [id, Math.min(99, qty)]))
}
