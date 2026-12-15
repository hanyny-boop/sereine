import test from 'node:test'
import assert from 'node:assert/strict'
import {edgeHandler} from './edge-harness.mjs'
const body={action:'fee',address:'12 Test Street, Test Ward, City',ward:1003646,items:[{product_id:1,quantity:1}]}
async function run({auth=true,env=true,weight=500,input=body,fee=23000,pickup={}}={}){
 const calls=[]
 const data=[{id:1,package_g:weight,package_cm_l:30,package_cm_w:20,package_cm_h:10}]
 const db={auth:{getUser:async()=>({data:{user:auth?{id:'test'}:null}})},from(){return this},select(){return this},eq(){return this},in:async()=>({data})}
 const handler=await edgeHandler('../supabase/functions/ghn-quote/index.ts',db,{
 env:env?{GHN_STAGING_TOKEN:'fake-secret',GHN_STAGING_SHOP_ID:'123',...pickup}:{},
 fetch:async(url,init)=>{
  calls.push({url,init})
  assert.ok(url.startsWith('https://dev-online-gateway.ghn.vn/shiip/public-api/'))
  return Response.json({code:200,data:init.method==='GET'?[{_id:12,name:'Area'}]:{total:fee}})
 }})
 const res=await handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer local'},body:JSON.stringify(input)}))
 const result=await res.json()
 assert.ok(!JSON.stringify(result).includes('fake-secret'))
 return {result,calls,status:res.status}
}
test('GHN denies anonymous and unconfigured requests without sending addresses',async()=>{
 for(const opts of [{auth:false},{env:false},{weight:null},{input:{...body,ward:0}}]){
  const {status,calls}=await run(opts);assert.ok(status>=400);assert.equal(calls.length,0)
 }
})
test('GHN uses only verified packing and staging rates, never creates a shipment',async()=>{
 for(const weight of [500,20000]){
  const {result,calls}=await run({weight,input:{...body,fee:0,weight:1,phone:'private'}})
  assert.deepEqual(result,{fee:23000,mode:'staging'});assert.equal(calls.length,1)
  assert.ok(calls[0].url.endsWith('/shipping-order/fee'))
  const sent=JSON.parse(calls[0].init.body)
  assert.equal(sent.weight,weight);assert.equal(sent.service_type_id,weight===500?2:5)
  assert.equal(sent.phone,undefined);assert.equal(sent.to_ward_id_v2,body.ward)
 }
 assert.equal((await run({fee:null})).status,502)
})
test('GHN uses two-level province and ward lists',async()=>{
 for(const action of ['provinces','wards']){
 const {result,calls}=await run({input:{action,province:123}})
 assert.deepEqual(result.rows,[{id:12,name:'Area'}]);assert.equal(calls[0].init.method,'GET')
 }
})
test('Checkout fetches the rate again on submit and strips browser-supplied fees',async()=>{
 const calls=[],rates=[23000,26000]
 const db={auth:{getUser:async()=>({data:{user:{id:'test'}}})},from(){return this},select(){return this},eq(){return this},
 in:async()=>({data:[{id:1,package_g:300,package_cm_l:20,package_cm_w:10,package_cm_h:5}]}),
 rpc:async(name,args)=>{calls.push(args.p_delivery);return {data:name==='quote_checkout_v3'?{}:{code:'PRICE_CHANGED',quote:{shippingFee:args.p_delivery.ghnFee}}}}}
 const handler=await edgeHandler('../supabase/functions/create-order/index.ts',db,{env:{GHN_STAGING_TOKEN:'test',GHN_STAGING_SHOP_ID:'123'},fetch:async()=>Response.json({code:200,data:{total:rates.shift()}})})
 const post=payload=>handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer local'},body:JSON.stringify(payload)}))
 const delivery={method:'delivery',region:'domestic',ward:body.ward,address:body.address,ghnFee:1}
 const payload={delivery,items:body.items,customer:{name:'Test',phone:'0900000000',address:body.address,email:''},requestId:crypto.randomUUID(),expectedFingerprint:'old'}
 assert.equal((await post({...payload,mode:'quote'})).status,200)
 assert.equal((await post(payload)).status,409)
 assert.deepEqual(calls.map(c=>c.ghnFee),[23000,26000])
 assert.equal((await post(payload)).status,503)
 assert.equal((await post({...payload,customer:{...payload.customer,address:'A different address'}})).status,400)
 assert.equal(calls.length,2)
})

const carrierEnv={
 GHN_STAGING_TOKEN:'ghn-secret',GHN_STAGING_SHOP_ID:'123',
 GHTK_STAGING_TOKEN:'ghtk-secret',GHTK_STAGING_PARTNER_CODE:'TEST',
 GHTK_STAGING_PICK_PROVINCE:'Hồ Chí Minh',GHTK_STAGING_PICK_DISTRICT:'Quận 5',
 AHAMOVE_STAGING_TOKEN:'aha-secret',AHAMOVE_STAGING_PICK_ADDRESS:'1 Test Street, Quận 5, Hồ Chí Minh',
 AHAMOVE_STAGING_TEST_PHONE:'0900000000',AHAMOVE_STAGING_TRUCK_SERVICE:'SGN-TRUCK-500',
 AHAMOVE_STAGING_TRUCK_MAX_G:'500000',AHAMOVE_STAGING_TRUCK_MAX_CM:'180,130,160',
}
const domestic={method:'delivery',region:'domestic',address:'12 Test Street, Phường 1, Quận 2, Test Province',province:'Test Province',district:'Quận 2',wardName:'Phường 1',ward:12}
const local={method:'delivery',region:'hcm',address:'12 Test Street, Phường 1, Quận 5, Hồ Chí Minh'}
async function mockCarriers(env=carrierEnv){
 const requests=[],writes=[]
 const db={auth:{getUser:async()=>({data:{user:{id:'test'}}})},from(){return this},select(){return this},eq(){return this},
  in:async()=>({data:[{id:1,package_g:25000,package_cm_l:95,package_cm_w:55,package_cm_h:43}]}),
  rpc:async(name,args)=>{
   if(name==='quote_checkout_v3')return {data:{merchandiseTotal:500000}}
   writes.push({name,args})
   return {data:{orderId:'order-1',code:'TEST',token:'token',total:500000+args.p_delivery.carrierFee,orderState:'awaiting_payment'}}
  }}
 const handler=await edgeHandler('../supabase/functions/create-order/index.ts',db,{env,fetch:async(url,init)=>{
  requests.push({url,body:JSON.parse(init.body)})
  if(url.includes('ghn.vn'))return Response.json({code:200,data:{total:23000}})
  if(url==='https://services-staging.ghtklab.com/services/shipment/3pl/fee')return Response.json({success:true,data:{total_value:38000}})
  if(url==='https://partner-apistg.ahamove.com/v3/orders/estimates')return Response.json([{service_id:'SGN-TRUCK-500',data:{total_fee:85000,total_price:90000}}])
  throw Error('Unexpected endpoint')
 }})
 const post=payload=>handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer local'},body:JSON.stringify({items:body.items,...payload})}))
 return {post,requests,writes}
}

test('checkout only lists successful carrier estimates and never sends customer identity',async()=>{
 const {post,requests,writes}=await mockCarriers()
 const result=await post({mode:'shipping_rates',delivery:domestic})
 assert.deepEqual((await result.json()).rates,[{carrier:'ghn',fee:23000},{carrier:'ghtk',fee:38000}])
 const aha=await post({mode:'shipping_rates',delivery:local,customer:{name:'Private',phone:'0911223344'}})
 assert.deepEqual((await aha.json()).rates,[{carrier:'ahamove',fee:90000}])
 assert.equal(writes.length,0)
 const ghtk=requests.find(request=>request.url.includes('ghtklab'))
 assert.equal(ghtk.body.products[0].weight,25)
 assert.equal(ghtk.body.value,500000)
 assert.equal(requests[2].body.path[1].cod,0)
 assert.equal(requests[2].body.package_detail[0].length,95)
 assert.ok(!JSON.stringify(requests).includes('0911223344'))
})

test('checkout sends one SePay payment for merchandise plus the server rate',async()=>{
 const {post,writes}=await mockCarriers()
 const res=await post({delivery:{...domestic,carrier:'ghtk',carrierFee:1,ghnFee:1},
  customer:{name:'Test',phone:'0900000000',address:domestic.address,email:''},
  requestId:crypto.randomUUID(),expectedFingerprint:'reviewed'})
 assert.equal(res.status,200)
 assert.equal(writes[0].name,'create_order_with_carrier_v3')
 assert.equal(writes[0].args.p_delivery.carrierFee,38000)
 assert.equal(writes[0].args.p_delivery.ghnFee,undefined)
 const result=await res.json()
 assert.equal(result.total,538000)
 assert.equal(Object.fromEntries(result.checkoutFields).order_amount,'538000')
})

test('unconfigured and oversized carrier routes are omitted, other rates still work',async()=>{
 const {post,requests}=await mockCarriers({...carrierEnv,GHTK_STAGING_TOKEN:'',AHAMOVE_STAGING_TRUCK_MAX_G:'20000'})
 assert.deepEqual((await (await post({mode:'shipping_rates',delivery:domestic})).json()).rates,[{carrier:'ghn',fee:23000}])
 assert.deepEqual((await (await post({mode:'shipping_rates',delivery:local})).json()).rates,[])
 assert.equal(requests.length,1)
 assert.equal((await post({mode:'quote',delivery:{...domestic,carrier:'ahamove'}})).status,400)
})

test('explicit demo quotes use fixed rates and keep the carrier network idle',async()=>{
 const {post,requests,writes}=await mockCarriers({})
 for(const [delivery,carrier,fee] of [[domestic,'ghtk',45000],[local,'ahamove',65000]]){
  const res=await post({mode:'shipping_rates',delivery:{...delivery,demo:true}})
  assert.deepEqual((await res.json()).rates,[{carrier,fee,demo:true}])
  const order=await post({delivery:{...delivery,carrier,demo:true,carrierFee:1},
   customer:{name:'Test',phone:'0900000000',address:delivery.address,email:''},
   requestId:crypto.randomUUID(),expectedFingerprint:'reviewed'})
  assert.equal(order.status,200)
  assert.equal(Object.fromEntries((await order.json()).checkoutFields).order_amount,String(500000+fee))
 }
 assert.ok(writes.every(write=>write.args.p_delivery.demo===true))
 assert.equal(requests.length,0)
 assert.equal((await post({mode:'shipping_rates',paymentMethod:'live',delivery:{...local,demo:true}})).status,400)
})

test('GHN staging uses only the configured pickup and rejects incomplete settings',async()=>{
 const pickup={GHN_STAGING_PICK_ADDRESS:'12 Example Street, Test Ward, City',GHN_STAGING_PICK_WARD_ID:'1003510'}
 const {calls}=await run({pickup,input:{...body,from_ward_id_v2:1,from_address_v2:'ignore'}})
 const request=JSON.parse(calls[0].init.body)
 assert.equal(request.is_new_from_address,true)
 assert.equal(request.from_ward_id_v2,1003510)
 assert.equal(request.from_address_v2,pickup.GHN_STAGING_PICK_ADDRESS)
 assert.equal((await run({pickup:{GHN_STAGING_PICK_ADDRESS:'No ward'}})).calls.length,0)
})
