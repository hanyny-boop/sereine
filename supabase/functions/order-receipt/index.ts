import {receiptEmailAllowed,receiptEmailSettings} from '../_shared/receipt-email-settings.ts'
import {actor,dbClient,responses} from '../_shared/commerce.ts'
import {downloadInvoice,invoiceSettings,syncReceiptInvoice} from '../_shared/einvoice.ts'
Deno.serve(async req=>{
 const {json,preflight}=responses(req);if(preflight)return preflight
 if(req.method!=='POST')return json({},405)
 const db=dbClient(),user=await actor(db,req);if(!user)return json({error:'Sign in to view your payment receipt.'},401)
 let input;try{input=await req.json()}catch{return json({},400)}
 if(typeof input.orderId!=='string')return json({},400)
 const {data:order,error}=await db.from('orders').select('id,user_id,status').eq('id',input.orderId).maybeSingle()
 if(error)return json({error:'Receipt is temporarily unavailable.'},503)
 if(!order)return json({},404)
 if(order.user_id!==user.id){const {data:admin}=await db.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle();if(!admin)return json({},404)}
 if(order.status!=='paid')return json({error:'Payment has not been verified.'},409)
 try{
  const ensured=await db.rpc('ensure_verified_receipt',{p_order_id:order.id});if(ensured.error)throw ensured.error
  if(!ensured.data)return json({receipt:null,emailConfigured:false,invoiceConfigured:Boolean(invoiceSettings())})
  if(input.action==='refresh-invoice')await syncReceiptInvoice(db,ensured.data)
  const {data:stored,error:readError}=await db.from('order_receipts').select('*').eq('id',ensured.data).single();if(readError)throw readError
  const {email_attachment,...receipt}=stored
  if(input.action==='download-invoice')return json({file:await downloadInvoice(receipt,input.type||'pdf')})
  const emailSettings=receiptEmailSettings(),emailConfigured=receipt.user_id===user.id&&receiptEmailAllowed(emailSettings,user.email)
  return json({receipt,emailConfigured,emailTestMode:emailConfigured&&emailSettings.testOnly,invoiceConfigured:receipt.document.isTest!==false&&Boolean(invoiceSettings()),suggestedEmail:(emailSettings.testOnly&&receipt.attempts===0?user.email:receipt.recipient)||user.email||''})
 }catch{return json({error:'Receipt is temporarily unavailable.'},503)}
})
