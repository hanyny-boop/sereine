import {queueOrderReceipt} from '../_shared/receipt-mail.ts'
import {createClient} from 'npm:@supabase/supabase-js@2'
import {reconcileSandbox} from '../_shared/payment-gateway.ts'
Deno.serve(async req=>{
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})
 if(req.method!=='POST')return json({},405)
 let body;try{body=await req.json()}catch{return json({},400)}
 const code=body?.order?.order_invoice_number
 if(typeof code!=='string'||!/^(DH\d{8}|SR[A-F0-9]{12})$/.test(code))return json({success:true})
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
 const {data:order,error}=await db.from('orders').select('id,status,total,payment_code,payment_mode,is_test,payment_method').eq('payment_code',code).in('payment_mode',['sepay_sandbox','sepay_live']).maybeSingle()
 if(error)return json({success:false},503)
 if(!order)return json({success:true})
 if(order.payment_mode==='sepay_live'){
  const secret=Deno.env.get('SEPAY_LIVE_IPN_KEY')
  if(!secret||req.headers.get('X-Secret-Key')!==secret)return json({success:false},401)
  if(body.notification_type!=='ORDER_PAID')return json({success:true})
 }
 // Never trust the callback status or amount. Authenticate directly to SePay
 // using the server secret and reconcile the exact invoice, currency and total.
 try{
 await reconcileSandbox(db,order,true);await queueOrderReceipt(db,order.id);return json({success:true})}catch{return json({success:false},503)}
})
