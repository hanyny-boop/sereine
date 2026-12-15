import assert from 'node:assert/strict'
import {test} from 'node:test'
import {edgeHandler} from './edge-harness.mjs'

test('Cancellation API authenticates the customer and returns server confirmation conflicts clearly',async()=>{
 let signedIn=true,errorCode=null,calls=0
 const db={auth:{getUser:async()=>signedIn?{data:{user:{id:'actual-customer'}}}:{error:Error('Invalid token')}},rpc:async(name,args)=>{
  calls++;assert.equal(name,'customer_order_action');assert.equal(args.p_actor,'actual-customer');assert.equal(args.p_action,'cancel');assert.equal(args.p_id,'sample-order')
  return errorCode?{error:{message:errorCode}}:{data:{orderId:'sample-order',orderState:'cancelled'}}
 }}
 const handler=await edgeHandler('../supabase/functions/order-actions/index.ts',db)
 const request=()=>handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({id:'sample-order',action:'cancel',p_actor:'forged',record:{revision:1,reason:'Changed my mind'}})}))
 signedIn=false;assert.equal((await request()).status,401);assert.equal(calls,0)
 signedIn=true;errorCode='ORDER_ALREADY_CONFIRMED';let response=await request();assert.equal(response.status,409);assert.match((await response.json()).error,/already confirmed.*no longer be cancelled/)
 errorCode='ORDER_NOT_FOUND';response=await request();assert.equal(response.status,409);assert.equal((await response.json()).error,'Order not found.')
 errorCode=null;response=await request();assert.equal(response.status,200);assert.equal((await response.json()).orderState,'cancelled')
})
