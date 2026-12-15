export function promotionActive(config, now = Date.now()) {
  const start = Date.parse(config?.startsAt), end = Date.parse(config?.endsAt)
  return config?.enabled === true && config.percent === 10 && Number.isFinite(start) && end > start && now >= start && now < end
}
export function productPrice(product, config, now = Date.now()) {
  const base = Number(product?.price) || 0
  const eligible = product?.active !== false && product?.purchase_enabled !== false && product?.price_status !== 'indicative' && Number.isSafeInteger(base) && base > 0
  const onSale = eligible && promotionActive(config, now) && config.productIds.includes(Number(product.id))
  const saving = onSale ? Math.floor((base * 10 + 50) / 100) : 0
  return {base, price:base-saving, saving, onSale, promotionId:onSale?config.id:null}
}
export function cartPricing(items, config, now = Date.now()) {
  const lines = items.filter(({product})=>product && product.active !== false && product.purchase_enabled !== false && product.price_status !== 'indicative' && Number(product.price)>0)
    .map(({product,quantity})=>({productId:product.id, quantity, ...productPrice(product,config,now)}))
  const before = lines.reduce((sum,line)=>sum+line.base*line.quantity,0)
  const savings = lines.reduce((sum,line)=>sum+line.saving*line.quantity,0)
  const fingerprint = [...lines].sort((a,b)=>a.productId-b.productId).map(l=>`${l.productId}:${l.quantity}:${l.base}:${l.price}:${l.promotionId||''}`).join('|')
  return {lines, before, savings, total:before-savings, fingerprint}
}
