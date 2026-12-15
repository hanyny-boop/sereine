import {ahamoveRate,ghtkRate,shippingInput,shippingParcels,type Carrier} from '../_shared/shipping-rates.ts'
import {stagingFee} from '../_shared/ghn.ts'
import {gatewaySettings,sandboxForm} from '../_shared/payment-gateway.ts'
import {dbClient,responses,actor,commerceError,validCustomer,orderItems} from '../_shared/commerce.ts'
Deno.serve(async req=>{
 const {json,preflight}=responses(req);if(preflight)return preflight
 if(req.method!=='POST')return json({error:'Method not allowed'},405)
 try{
  const db=dbClient(),user=await actor(db,req);if(!user)return json({error:'Sign in required'},401)
  const payload=await req.json();let items;try{items=orderItems(payload.items)}catch{return json({error:'Check your bag quantities.'},400)}
  const input=payload.delivery||{method:'delivery',region:'hcm'},method=payload.paymentMethod||'sepay_sandbox'
  const delivery:{method:string,region:string,ghnFee?:number,ward?:number,address?:string,carrier?:Carrier,carrierFee?:number,demo?:true}={method:input.method,region:input.region}
  const exam=method==='sepay_exam'
  if(exam){
   if(items.some(item=>![100092,100061,100051].includes(item.product_id)))return json({error:'Invalid selection'},400)
   gatewaySettings(true)
  }
  const live=method==='sepay_live'
  if(live){
   const {data:admin}=await db.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle()
   if(!admin)return json({error:'Admin only'},403)
   if(input.carrier||input.demo||payload.mode==='shipping_rates')return json({error:'Test shipping is unavailable for live payments.'},400)
   gatewaySettings(true)
  }
  const canRate=delivery.method==='delivery'&&(method==='sepay_sandbox'||exam)&&['hcm','domestic'].includes(delivery.region)
  const carrier=input.carrier || (delivery.region==='domestic'&&input.ward?'ghn':null)
  const ratesMode=payload.mode==='shipping_rates'
  const demo=input.demo===true
  const demoCarrier=delivery.region==='hcm'?'ahamove':'ghtk'
  if(demo&&(!canRate||(!ratesMode&&carrier!==demoCarrier)))return json({error:'Invalid demo delivery option.'},400)
  if(carrier&&!((delivery.region==='domestic'&&['ghn','ghtk'].includes(carrier))||(delivery.region==='hcm'&&carrier==='ahamove')))return json({error:'Invalid delivery carrier.'},400)
  if(ratesMode||carrier){
   if(!canRate)return json({error:'Invalid delivery carrier.'},400)
   let destination
   try{destination=shippingInput(input)}catch{return json({error:'Check your delivery address.'},400)}
   if(!ratesMode&&payload.mode!=='quote'&&payload.customer?.address!==destination.address)return json({error:'Check your delivery address.'},400)

   let parcels:ReturnType<typeof shippingParcels>|undefined
   const loadParcels=()=>parcels??=shippingParcels(db,items)
   async function rate(code:Carrier){
    if(demo)return code==='ahamove'?65000:45000
    if(code==='ghn')return stagingFee(db,items,destination)
    const packages=await loadParcels()
    if(code==='ahamove')return ahamoveRate(packages,destination)
    const addressParts=destination.address.split(',').map(part=>part.trim())
    if(!destination.wardName||![destination.province,destination.district,destination.wardName].every(part=>part&&addressParts.includes(part)))throw Error('INVALID_ADDRESS')
    if(exam)return ghtkRate(packages,destination,items.reduce((sum,item)=>sum+1000*item.quantity,0))
    const {data,error}=await db.rpc('quote_checkout_v3',{p_items:items,p_delivery:delivery,p_method:method})
    if(error||!Number.isSafeInteger(data?.merchandiseTotal))throw Error('RATE_UNAVAILABLE')
    return ghtkRate(packages,destination,data.merchandiseTotal)
   }

   if(ratesMode){
    const choices:Carrier[]=demo?[demoCarrier]:delivery.region==='hcm'?['ahamove']:['ghn','ghtk']
    const results=await Promise.allSettled(choices.map(rate))
    const rates=results.flatMap((result,index)=>result.status==='fulfilled'?[{carrier:choices[index],fee:result.value,...(demo?{demo:true}:{})}]:[])
    return json({rates,packingRequired:!rates.length&&results.some(result=>result.status==='rejected'&&result.reason?.message==='PACKING_REQUIRED')})
   }

   try{
    const fee=await rate(carrier)
    delivery.address=destination.address
    if(carrier==='ghn'){
     delivery.ghnFee=fee
     delivery.ward=destination.ward!
    }else{
     delivery.carrier=carrier
     delivery.carrierFee=fee
     if(demo)delivery.demo=true
    }
   }catch(e){
    return json({error:e instanceof Error&&e.message==='PACKING_REQUIRED'?'Parcel measurements need confirmation.':
     carrier==='ghn'?'GHN test rates are unavailable.':'Selected carrier rate is unavailable.'},503)
   }
  }
  if(exam){
   const quote=payload.mode==='quote'
   if(!quote){
    const invalid=validCustomer(payload.customer)
    if(invalid||payload.confirmReal!==true||!payload.expectedFingerprint||!payload.requestId)return json({error:invalid||'Confirm payment first.'},400)
   }
   const {data,error}=await db.rpc('exam_checkout',{p_user:user.id,p_customer:quote?{}:payload.customer,p_items:items,p_delivery:delivery,p_expected:quote?null:payload.expectedFingerprint,p_request:quote?null:payload.requestId})
   if(error)return json(commerceError(error),409)
   if(quote)return json({quote:data,pricingVersion:3})
   if(data.code==='PRICE_CHANGED')return json(data,409)
   return json({...data,checkoutSource:data.checkoutSource??'buy_now',...(data.orderState==='awaiting_payment'?await sandboxForm(data):{}),pricingVersion:3})
  }
  if(payload.mode==='quote'){
   const {data,error}=await db.rpc('quote_checkout_v3',{p_items:items,p_delivery:delivery,p_method:method})
   if(error)return json(commerceError(error),409)
   return json({quote:data,pricingVersion:3})
  }
  const invalid=validCustomer(payload.customer,delivery.region==='international');if(invalid)return json({error:invalid},400)
  if(typeof payload.expectedFingerprint!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(payload.requestId||''))return json({error:'Please refresh checkout to verify the total.'},409)
  if(method==='sepay_sandbox')try{gatewaySettings()}catch{return json({error:'Sandbox payment is temporarily unavailable. Your bag is saved.'},503)}
  const {data,error}=await db.rpc(live?'create_order_v3_review_flow':delivery.carrier||input.carrier==='ghn'?'create_order_with_carrier_v3':'create_order_v3',{p_user_id:user.id,p_customer:payload.customer,p_items:items,p_delivery:delivery,p_method:method,p_expected:payload.expectedFingerprint,p_request_id:payload.requestId})
  if(error)return json(commerceError(error),409)
  if(data.code==='PRICE_CHANGED')return json({...data,error:'Please review your updated total.'},409)
  return json({...data,...((!live&&data.orderState==='awaiting_payment')?await sandboxForm(data):{}),pricingVersion:3})
 }catch{return json({error:'Checkout could not be completed. Your details are saved; please try again.'},500)}
})
