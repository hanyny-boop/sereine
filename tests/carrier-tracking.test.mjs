import test from 'node:test'
import assert from 'node:assert/strict'
import {edgeHandler} from './edge-harness.mjs'

const orderId='12345678-1234-1234-1234-123456789012'
const order={shipping_carrier:'GHTK BBS',tracking_number:'S1.A1.17373471',status:'paid',
 payment_mode:'sepay_sandbox',is_test:true,shipping_method:'delivery'}

async function lookup({row=order,user={id:'owner'},provider={success:true,order:{label_id:order.tracking_number,status:'4',customer_tel:'private'}},keys=true}={}){
 const filters=[],calls=[]
 const db={auth:{getUser:async()=>({data:{user}})},from(){return this},select(){return this},
  eq(...args){filters.push(args);return this},maybeSingle:async()=>({data:row})}
 const handler=await edgeHandler('../supabase/functions/carrier-tracking/index.ts',db,{
  env:keys?{GHTK_STAGING_TOKEN:'secret',GHTK_STAGING_PARTNER_CODE:'shop',AHAMOVE_STAGING_TOKEN:'secret'}:{},
  fetch:async(url,init)=>{calls.push({url,init});return Response.json(provider)},
 })
 const response=await handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer local'},
  body:JSON.stringify({orderId,trackingNumber:'browser-override'})}))
 return {http:response.status,body:await response.json(),filters,calls}
}

test('tracking checks ownership and exposes only normalized status and check time',async()=>{
 const {http,body,filters,calls}=await lookup()
 assert.equal(http,200)
 assert.deepEqual(filters,[['id',orderId],['user_id','owner']])
 assert.equal(body.status,'out_for_delivery')
 assert.deepEqual(Object.keys(body).sort(),['checkedAt','status'])
 assert.equal(calls[0].url,'https://services-staging.ghtklab.com/services/shipment/v2/'+order.tracking_number)
 assert.equal(calls[0].init.redirect,'error')
})

test('no carrier lookup for anonymous, other users, demo codes, live orders, or missing keys',async()=>{
 for(const [options,http] of [[{user:null},401],[{row:null},404],[{row:{...order,tracking_number:'DEMO-1'}},200],
  [{row:{...order,is_test:false}},200],[{keys:false},503]]){
  const response=await lookup(options)
  assert.equal(response.http,http)
  assert.equal(response.calls.length,0)
 }
})

test('Ahamove completed trips distinguish delivery, return and uncertain results',async()=>{
 const row={...order,shipping_carrier:'Ahamove',tracking_number:'24ABCD'}
 for(const [points,sub_status,expected] of [[[{status:'COMPLETED'}],undefined,'delivered'],
  [[{status:'FAILED'}],undefined,'completed_review'],[[],'IN_RETURN','returning'],[[],'RETURNED','returned']]){
  const {body,calls}=await lookup({row,provider:{_id:'24ABCD',status:'COMPLETED',sub_status,path:[{},...points]}})
  assert.equal(body.status,expected)
  assert.equal(calls[0].url,'https://partner-apistg.ahamove.com/v3/orders/24ABCD')
 }
 const result=await lookup({row,provider:{_id:'WRONG',status:'COMPLETED'}})
 assert.equal(result.http,503)
})
