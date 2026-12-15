import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {webcrypto,createHmac} from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import {transform} from 'esbuild'
const {code}=await transform(readFileSync(new URL('../supabase/functions/_shared/payment-gateway.ts',import.meta.url),'utf8'),{loader:'ts',format:'cjs'})
function gateway(remote,env='sandbox'){
 const module={exports:{}}
 runInNewContext(code,{module,exports:module.exports,crypto:webcrypto,TextEncoder,Uint8Array,btoa,AbortSignal,fetch:async()=>({ok:true,json:async()=>({data:remote?[remote]:[]})}),Deno:{env:{get:k=>({SEPAY_PG_ENV:env,SEPAY_PG_MERCHANT_ID:'TEST-MERCHANT',SEPAY_PG_SECRET_KEY:'test-secret'}[k])}}})
 return module.exports
}
test('sandbox form signs the exact discounted amount, field order and callback; never returns real-bank QR',async()=>{
 const form=await gateway().sandboxForm({orderId:'test-order',token:'test-token',code:'DH12345678',total:22401000})
 assert.equal(form.checkoutAction,'https://pay-sandbox.sepay.vn/v1/checkout/init');assert.equal(form.paymentMode,'sepay_sandbox')
 const fields=form.checkoutFields,plain=fields.slice(0,-1).map(([k,v])=>`${k}=${v}`).join(',')
 assert.equal(fields.at(-1)[1],createHmac('sha256','test-secret').update(plain).digest('base64'))
 assert.equal(fields[0][1],'22401000');assert.equal(form.qrUrl,undefined)
 await assert.rejects(gateway(null,'production').sandboxForm({}),/configuration/)
})
test('provider verification rejects wrong amount/currency and only marks captured sandbox invoices paid',async()=>{
 const order={id:'local',payment_code:'DH12345678',total:22401000,status:'pending',payment_mode:'sepay_sandbox'}
 let writes=0
 const db={rpc:async(name,args)=>{assert.equal(name,'settle_sandbox_order');assert.equal(args.p_total,22401000);writes++;return{data:args.p_state,error:null}}}
 for(const remote of [null,{order_invoice_number:'wrong'},{order_invoice_number:order.payment_code,order_currency:'VND',order_amount:'22401000',order_status:'AUTHENTICATION_NOT_NEEDED'}])assert.equal(await gateway(remote).reconcileSandbox(db,order),'pending')
 for(const override of [{order_amount:'24890000'},{order_currency:'USD'}])await assert.rejects(gateway({id:'remote',order_invoice_number:order.payment_code,order_currency:'VND',order_amount:'22401000',order_status:'CAPTURED',...override}).reconcileSandbox(db,order),/amount/)
 assert.equal(writes,0)
 assert.equal(await gateway({id:'remote',order_invoice_number:order.payment_code,order_currency:'VND',order_amount:'22401000',order_status:'CAPTURED'}).reconcileSandbox(db,order),'paid');assert.equal(writes,1)
 assert.equal(await gateway().reconcileSandbox(db,{...order,payment_mode:'bank_transfer'}),'pending');assert.equal(writes,1)
})
test('late verified payments for closed orders are sent to the atomic settlement rule',async()=>{
 const remote={id:'late',order_invoice_number:'SR123456789ABC',order_currency:'VND',order_amount:'100000',order_status:'CAPTURED'}
 let writes=0
 const db={rpc:async(name,args)=>{assert.equal(name,'settle_sandbox_order');assert.equal(args.p_state,'paid');writes++;return{data:'paid',error:null}}}
 for(const status of ['expired','cancelled','failed'])await gateway(remote).reconcileSandbox(db,{id:'closed',payment_code:remote.order_invoice_number,total:100000,status,payment_mode:'sepay_sandbox'})
 assert.equal(writes,3)
})

test('live checkout requires reviewed live orders and independently verified SePay capture',async()=>{
 const module={exports:{}},order={orderId:'a',token:'b',code:'SR123456789ABC',total:22401000,status:'pending',paymentMode:'sepay_live',paymentMethod:'sepay_live',isTest:false,orderState:'awaiting_payment'}
 const provider={order_invoice_number:order.code,order_currency:'VND',order_amount:order.total,order_id:'remote',order_status:'CAPTURED'}
 runInNewContext(code,{module,exports:module.exports,crypto:webcrypto,TextEncoder,Uint8Array,btoa,AbortSignal,fetch:async(url,options)=>{
  assert.equal(new URL(url).origin,'https://pgapi.sepay.vn')
  assert.equal(options.headers.Authorization,'Basic '+btoa('live-id:live-key'))
  return {ok:true,json:async()=>({data:[provider]})}
 },Deno:{env:{get:k=>({SEPAY_LIVE_MERCHANT_ID:'live-id',SEPAY_LIVE_SECRET_KEY:'live-key'}[k])}}})
 const api=module.exports
 for(const change of [{isTest:true},{orderState:'awaiting_details'},{paymentMethod:'sepay_sandbox'}])await assert.rejects(api.sandboxForm({...order,...change}))
 const form=await api.sandboxForm(order)
 assert.equal(form.checkoutAction,'https://pay.sepay.vn/v1/checkout/init')
 assert.equal(form.checkoutFields.at(-1)[1],createHmac('sha256','live-key').update(form.checkoutFields.slice(0,-1).map(x=>x.join('=')).join(',')).digest('base64'))
 const row={id:'a',payment_mode:order.paymentMode,payment_method:order.paymentMethod,is_test:false,total:order.total,payment_code:order.code,status:'pending'}
 let writes=0
 const db={rpc:async(name,p)=>{assert.equal(name,'settle_live_order');assert.equal(p.p_payload.provider,'sepay_live');writes++;return {data:'paid'}}}
 for(const change of [{total:1},{is_test:true},{payment_code:'other'}])await assert.rejects(api.reconcileSandbox(db,{...row,...change},true))
 assert.equal(writes,0)
 assert.equal(await api.reconcileSandbox(db,row,true),'paid')
 assert.equal(writes,1)
})
