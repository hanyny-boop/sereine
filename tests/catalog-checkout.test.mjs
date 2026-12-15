import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {webcrypto} from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import {transform} from 'esbuild'
const promotion=JSON.parse(readFileSync(new URL('../supabase/functions/_shared/promotion-config.json',import.meta.url),'utf8'))
import {edgeHandler} from './edge-harness.mjs'
const customer={name:'Test Customer',phone:'0912345678',email:'test@example.test',address:'123 Example Street, Ward 1, Ho Chi Minh City'}
const request={customer,items:[{product_id:100092,quantity:2,price:1}],total:2,expectedFingerprint:'verified-pricing',requestId:'12345678-1234-4234-8234-123456789012'}
function handler(rpc,bank=true){
 const db={auth:{getUser:async()=>({data:{user:{id:'verified-user'}}})},rpc}
 const promise=edgeHandler('../supabase/functions/create-order/index.ts',db,{env:bank?{}:{SEPAY_PG_ENV:'disabled'}})
 return async body=>(await promise)(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer valid'},body:JSON.stringify(body)}))
}
test('server receives trusted identity/config and quantities; client prices are discarded',async()=>{
 let args
 const call=handler(async(name,params)=>{assert.equal(name,'create_order_v3');args=params;return {data:{orderId:'order',orderState:'awaiting_payment',token:'token',code:'DH12345678',total:44802000,before:49780000,savings:4978000}}})
 const response=await call(request),data=await response.json()
 assert.equal(response.status,200);assert.equal(data.total,44802000)
 assert.equal(data.checkoutFields[0][1],'44802000');assert.equal(data.checkoutAction,'https://pay-sandbox.sepay.vn/v1/checkout/init');assert.equal(data.qrUrl,undefined)
 assert.equal(args.p_user_id,'verified-user');assert.equal(args.p_promotion,undefined,'Promotion comes from the database, never the client')
 assert.deepEqual(JSON.parse(JSON.stringify(args.p_items)),[{product_id:100092,quantity:2}])
 assert.equal(args.p_expected,request.expectedFingerprint);assert.equal(args.p_request_id,request.requestId)
})
test('price changes return a review response without a payment QR',async()=>{
 const response=await handler(async()=>({data:{code:'PRICE_CHANGED',quote:{total:49780000,fingerprint:'expired'}}}))(request)
 const data=await response.json();assert.equal(response.status,409);assert.equal(data.code,'PRICE_CHANGED');assert.equal(data.qrUrl,undefined)
})
test('unavailable products and database failures block checkout',async()=>{
 const response=await handler(async()=>({error:Error('Product unavailable')}))(request)
 assert.equal(response.status,409);assert.equal((await response.json()).qrUrl,undefined)
})
test('read-only quote verifies prices without payment configuration',async()=>{
 const response=await handler(async(name)=>{assert.equal(name,'quote_checkout_v3');return {data:{fingerprint:'current',total:22401000}}},false)({mode:'quote',items:[{product_id:100092,quantity:1}]})
 const data=await response.json();assert.equal(response.status,200);assert.equal(data.pricingVersion,3);assert.equal(data.quote.total,22401000)
})
test('invalid quantities, delivery details and missing price consent never reach the database',async()=>{
 let calls=0
 const call=handler(async()=>{calls++;throw Error('Unexpected call')})
 for(const body of [{...request,items:[{product_id:100092,quantity:0}]},{...request,items:[{product_id:100092,quantity:60},{product_id:100092,quantity:60}]},...[{name:'A'},{phone:'1'},{email:'invalid'},{address:'Short'}].map(change=>({...request,customer:{...customer,...change}}))])assert.equal((await call(body)).status,400)
 assert.equal((await call({...request,expectedFingerprint:undefined})).status,409);assert.equal(calls,0)
})
