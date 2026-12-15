import {dbClient,responses,actor,commerceError} from '../_shared/commerce.ts'
import {sandboxForm} from '../_shared/payment-gateway.ts'
Deno.serve(async req=>{
 const {json,preflight}=responses(req);if(preflight)return preflight
 if(req.method!=='POST')return json({error:'Method not allowed'},405)
 try{
  const db=dbClient(),user=await actor(db,req);if(!user)return json({error:'Sign in required'},401)
  const {id,action,record={}}=await req.json()
  if(!['read','review','accept','cancel','address'].includes(action)||typeof id!=='string')return json({error:'Invalid request'},400)
  if(['accept','read'].includes(action)){
  const {data:current,error:lookupError}=await db.from('orders').select('payment_mode,shipping_method').eq('id',id).eq('user_id',user.id).maybeSingle()
  if(lookupError||!current)return json({},404)
  if(current.payment_mode==='sepay_live'&&['accept','read'].includes(action)){
   const {data:admin}=await db.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle()
   if((!admin&&current.shipping_method!=='exam')||record.livePayment!==true)return json({error:'Confirm live payment first.'},403)
  }
  }
  const {data,error}=await db.rpc('customer_order_action',{p_actor:user.id,p_id:id,p_action:action,p_record:record})
  if(error)return json(commerceError(error),409)
  if(data.code==='PRICE_CHANGED')return json(data,409)
  return json({...data,...(data.orderState==='awaiting_payment'&&(data.paymentMethod==='sepay_sandbox'||(data.paymentMethod==='sepay_live'&&['accept','read'].includes(action)))?await sandboxForm(data):{})})
 }catch{return json({error:'We could not update your order. Please try again.'},500)}
})
