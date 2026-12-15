import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {promotionActive,productPrice,cartPricing} from '../src/promotion-rules.js'
import {cartAfterPayment} from '../src/commerce-utils.js'
import {checkoutRequest} from '../src/checkout-api.js'
const config=JSON.parse(await readFile(new URL('../supabase/functions/_shared/promotion-config.json',import.meta.url)))
const now=Date.parse(config.startsAt)+1000,sofa={id:100092,price:24890000,active:true,purchase_enabled:true,price_status:'confirmed'}
test('Aura Sofa uses the unchanged base and exactly 10% savings',()=>{
 assert.deepEqual(productPrice(sofa,config,now),{base:24890000,price:22401000,saving:2489000,onSale:true,promotionId:config.id})
 assert.equal(sofa.price,24890000)
})
test('start is inclusive, end is exclusive; scheduled/disabled/invalid offers are ignored',()=>{
 const start=Date.parse(config.startsAt),end=Date.parse(config.endsAt)
 assert.equal(promotionActive(config,start-1),false);assert.equal(promotionActive(config,start),true)
 assert.equal(promotionActive(config,end-1),true);assert.equal(promotionActive(config,end),false)
 assert.equal(productPrice(sofa,config,end).price,24890000)
 for(const override of [{enabled:false},{percent:20},{startsAt:'invalid'},{endsAt:config.startsAt}])assert.equal(promotionActive({...config,...override},now),false)
 assert.equal(end-start,14*24*60*60*1000)
})
test('only selected purchasable products receive the offer once',()=>{
 for(const override of [{id:999},{active:false},{purchase_enabled:false},{price_status:'indicative'}])assert.equal(productPrice({...sofa,...override},config,now).saving,0)
 assert.equal(productPrice(sofa,{...config,productIds:[100092,100092]},now).saving,2489000)
})
test('integer VND rounding is per unit and matches PostgreSQL round',()=>{
 assert.equal(productPrice({...sofa,price:105},config,now).saving,11)
 assert.equal(productPrice({...sofa,price:104},config,now).saving,10)
})
test('mixed cart, quantity changes, removal and undo preserve exact totals',()=>{
 const full={...sofa,id:999,price:1000000}
 const calculate=items=>cartPricing(items,config,now)
 const one=calculate([{product:sofa,quantity:1},{product:full,quantity:2}])
 assert.equal(one.before,26890000);assert.equal(one.savings,2489000);assert.equal(one.total,24401000)
 const two=calculate([{product:sofa,quantity:2},{product:full,quantity:2}])
 assert.equal(two.before,51780000);assert.equal(two.savings,4978000);assert.equal(two.total,46802000)
 const removed=calculate([{product:full,quantity:2}]);assert.equal(removed.savings,0);assert.equal(removed.total,2000000)
 assert.deepEqual(calculate([{product:sofa,quantity:1},{product:full,quantity:2}]),one)
 assert.equal(calculate([]).total,0)
})
test('expired cart price signature changes so checkout must request fresh consent',()=>{
 const items=[{product:sofa,quantity:2}],before=cartPricing(items,config,now),after=cartPricing(items,config,Date.parse(config.endsAt))
 assert.notEqual(before.fingerprint,after.fingerprint);assert.equal(after.savings,0);assert.equal(after.total,49780000)
})
test('quote fingerprint covers each item, quantity, regular and offer prices',()=>{
 const quote=cartPricing([{product:sofa,quantity:1}],config,now)
 assert.notEqual(quote.fingerprint,cartPricing([{product:sofa,quantity:2}],config,now).fingerprint)
 assert.notEqual(quote.fingerprint,cartPricing([{product:{...sofa,price:25000000},quantity:1}],config,now).fingerprint)
})
test('unavailable products excluded; payment clears only purchased quantities',()=>{
 assert.equal(cartPricing([{product:{...sofa,purchase_enabled:false},quantity:1}],config,now).total,0)
 assert.deepEqual(cartAfterPayment({100092:3,999:1},[{product_id:100092,quantity:2}]),{100092:1,999:1})
})
test('price-change response is exposed for review, never converted into a successful order',async()=>{
 const quote=cartPricing([{product:sofa,quantity:1}],config,now)
 const client={functions:{invoke:async()=>({error:{context:new Response(JSON.stringify({code:'PRICE_CHANGED',quote}),{status:409})}})}}
 const result=await checkoutRequest(client,{})
 assert.equal(result.code,'PRICE_CHANGED');assert.equal(result.orderId,undefined);assert.deepEqual(result.quote,quote)
})
test('unverified backend, network failures and ordinary backend errors block checkout',async()=>{
 await assert.rejects(checkoutRequest({functions:{invoke:async()=>({error:new Error('offline')})}},{}),/could not be verified/)
 await assert.rejects(checkoutRequest({functions:{invoke:async()=>({data:{error:'Product unavailable'}})}},{}),/Product unavailable/)
})
