import {actor,dbClient,responses} from '../_shared/commerce.ts'

const ghtkStates:Record<string,string>={
 '-1':'cancelled','1':'pending','2':'accepted','3':'in_transit','4':'out_for_delivery',
 '5':'delivered','6':'delivered','7':'pickup_failed','8':'delayed','9':'delivery_failed',
 '10':'delayed','11':'returned','12':'accepted','13':'compensation','20':'returning','21':'returned',
}
const ahaStates:Record<string,string>={
 IDLE:'pending',ASSIGNING:'pending',ACCEPTED:'accepted','IN PROCESS':'in_transit',
 CANCELLED:'cancelled',
}

Deno.serve(async request=>{
 const {json,preflight}=responses(request)
 if(preflight)return preflight
 if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405)
 try{
  const db=dbClient(),user=await actor(db,request)
  if(!user)return json({error:'SIGN_IN_REQUIRED'},401)
  const body=await request.json().catch(()=>null)
  const id=body?.orderId
  if(typeof id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return json({error:'INVALID_ORDER'},400)
  const {data:order,error}=await db.from('orders').select('shipping_carrier,tracking_number,status,payment_mode,is_test,shipping_method')
   .eq('id',id).eq('user_id',user.id).maybeSingle()
  if(error)return json({error:'TRACKING_UNAVAILABLE'},503)
  if(!order)return json({error:'ORDER_NOT_FOUND'},404)
  const code=order.tracking_number?.trim(),carrier=order.shipping_carrier?.trim().toLowerCase()
  if(order.status!=='paid'||!order.is_test||order.payment_mode!=='sepay_sandbox'||order.shipping_method!=='delivery'||
    !code||!(/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(code))||code.toUpperCase().startsWith('DEMO-')||
    !['ghtk','ghtk bbs','ahamove'].includes(carrier))return json({status:null})

  const ghtk=carrier!=='ahamove'
  const token=Deno.env.get(ghtk?'GHTK_STAGING_TOKEN':'AHAMOVE_STAGING_TOKEN')?.trim()
  const shop=ghtk?Deno.env.get('GHTK_STAGING_PARTNER_CODE')?.trim():null
  if(!token||(ghtk&&!shop))return json({error:'TRACKING_UNAVAILABLE'},503)
  const url=(ghtk?'https://services-staging.ghtklab.com/services/shipment/v2/':
   'https://partner-apistg.ahamove.com/v3/orders/')+encodeURIComponent(code)
  const headers:Record<string,string>=ghtk?{Token:token,'X-Client-Source':shop!}:{Authorization:'Bearer '+token}
  const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(8000)})
  if(!response.ok)return json({error:'TRACKING_UNAVAILABLE'},503)
  const result=await response.json()
  let status='unknown'
  if(ghtk){
   if(result?.success!==true||result.order?.label_id!==code)return json({error:'TRACKING_UNAVAILABLE'},503)
   const state=String(result.order.status)
   status=Object.hasOwn(ghtkStates,state)?ghtkStates[state]:'unknown'
  }else{
   if(result?._id!==code)return json({error:'TRACKING_UNAVAILABLE'},503)
   const state=result.status
   if(state==='COMPLETED'){
    const recipients=Array.isArray(result.path)?result.path.slice(1):[]
    status=result.sub_status==='IN_RETURN'?'returning':result.sub_status==='RETURNED'?'returned':
     recipients.length>0&&recipients.every((point:any)=>point?.status==='COMPLETED')?'delivered':'completed_review'
   }else if(Object.hasOwn(ahaStates,state))status=ahaStates[state]
  }
  return json({status,checkedAt:new Date().toISOString()})
 }catch{return json({error:'TRACKING_UNAVAILABLE'},503)}
})
