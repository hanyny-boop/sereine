import assert from 'node:assert/strict'
import {test} from 'node:test'
import {edgeHandler} from './edge-harness.mjs'
const base={id:'order',status:'pending',total:100000,payment_code:'SR-TEST',payment_mode:'sepay_sandbox',commerce_version:3,order_state:'awaiting_payment',payment_method:'sepay_sandbox',shipping_fee:0,expires_at:'2026-10-27T01:00:00Z',revision:1,cancellation_requested:false,cancellation_reason:null,refund_status:'not_required',fulfillment_status:'unconfirmed',customer_cancellation_locked:false,is_test:true}
function dbFor(order,{expire=false,expiryError=false}={}){
 let state={...order},settlements=0
 return {
  get state(){return state},get settlements(){return settlements},
  rpc:async(name,args)=>{
   if(name==='expire_commerce_orders'){
    if(expiryError)return {error:{message:'Unavailable'}}
    if(expire)state={...state,status:'cancelled',order_state:'cancelled',cancellation_reason:'payment_timeout'}
    return {data:1}
   }
   assert.equal(name,'settle_sandbox_order');assert.equal(args.p_state,'paid');settlements++
   state={...state,status:'paid',order_state:'payment_review',fulfillment_status:'on_hold',expires_at:null};return {data:'paid'}
  },
  from:table=>{assert.equal(table,'orders');const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:state}),single:async()=>({data:state})};return query}
 }
}
const request=()=>new Request('https://example.test?id=order&token=token')
test('Expired unpaid orders return cancelled without a checkout form',async()=>{
 const db=dbFor(base,{expire:true})
 const handler=await edgeHandler('../supabase/functions/payment-status/index.ts',db,{fetch:async()=>Response.json({data:[]})})
 const response=await handler(request()),data=await response.json()
 assert.equal(response.status,200);assert.equal(data.status,'cancelled');assert.equal(data.orderState,'cancelled');assert.equal(data.cancellationReason,'payment_timeout');assert(!data.checkoutAction);assert(data.serverTime)
})
test('Payment received after timeout is reconciled into review, never normal completion',async()=>{
 const db=dbFor(base,{expire:true}),remote={id:'gateway',order_invoice_number:'SR-TEST',order_currency:'VND',order_amount:100000,order_status:'CAPTURED'}
 const handler=await edgeHandler('../supabase/functions/payment-status/index.ts',db,{fetch:async()=>Response.json({data:[remote]})})
 const data=await (await handler(request())).json()
 assert.equal(data.status,'paid');assert.equal(data.orderState,'payment_review');assert.equal(db.settlements,1);assert(!data.checkoutAction)
})
test('Paid cancellation request metadata remains separate from payment status',async()=>{
 const db=dbFor({...base,status:'paid',order_state:'confirmed',expires_at:null,cancellation_requested:true})
 const handler=await edgeHandler('../supabase/functions/payment-status/index.ts',db)
 const data=await (await handler(request())).json()
 assert.equal(data.status,'paid');assert.equal(data.orderState,'confirmed');assert.equal(data.cancellationRequested,true);assert.equal(data.refundStatus,'not_required');assert(!data.checkoutAction)
})
test('A failed deadline check never returns a payable checkout form',async()=>{
 const handler=await edgeHandler('../supabase/functions/payment-status/index.ts',dbFor(base,{expiryError:true}))
 assert.equal((await handler(request())).status,503)
})
