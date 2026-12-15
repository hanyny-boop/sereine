import {normalizeCart} from './commerce-utils.js'
export function selectedCart(cart, excluded=[]) {
 const skip=new Set(excluded.map(Number))
 return Object.fromEntries(Object.entries(normalizeCart(cart)).filter(([id])=>!skip.has(Number(id))))
}
export function readPurchaseIntent(storage, id, owner) {
 if(!/^[a-f0-9-]{36}$/i.test(id||''))return null
 try{const intent=JSON.parse(storage.getItem(`sereine:purchase:${id}`));if(!intent||!['cart','buy_now'].includes(intent.source)||Date.now()-intent.createdAt>86400000)return null;if(owner!==undefined&&intent.owner!==owner){if(intent.owner!=='guest')return null;intent.owner=owner;storage.setItem(`sereine:purchase:${id}`,JSON.stringify(intent))}return {...intent,items:normalizeCart(intent.items)}}catch{return null}
}
export function writePurchaseIntent(storage, items, source='cart', owner='guest') {
 const id=crypto.randomUUID(),value={source,owner,items:normalizeCart(items),createdAt:Date.now()}
 if(!Object.keys(value.items).length)throw Error('Select at least one available piece.')
 storage.setItem(`sereine:purchase:${id}`,JSON.stringify(value));return `/checkout?purchase=${id}`
}
export function checkoutItems(intent, cart) {
 if(!intent)return normalizeCart(cart)
 if(intent.source==='buy_now')return normalizeCart(intent.items)
 return Object.fromEntries(Object.entries(intent.items).filter(([id])=>cart[id]>0).map(([id,qty])=>[id,Math.min(qty,cart[id])]))
}
