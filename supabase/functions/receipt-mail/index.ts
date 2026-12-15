import {dbClient,responses,actor} from '../_shared/commerce.ts'
import {receiptEmailAllowed,receiptEmailSettings} from '../_shared/receipt-email-settings.ts'
import {dispatchReceipt} from '../_shared/receipt-mail.ts'
import {invoiceSettings,syncReceiptInvoice} from '../_shared/einvoice.ts'
Deno.serve(async req=>{
 const {json,preflight}=responses(req);if(preflight)return preflight
 if(req.method!=='POST')return json({},405)
 const db=dbClient(),worker=Deno.env.get('RECEIPT_WORKER_SECRET')
 if(worker&&req.headers.get('Authorization')===`Bearer ${worker}`){try{
  if(invoiceSettings()){
   const jobs=await db.from('order_receipts').select('id').in('einvoice_status',['not_requested','processing']).order('created_at').limit(10)
   for(const job of jobs.data||[])try{await syncReceiptInvoice(db,job.id)}catch{}
  }
  let sent=0;for(let i=0;i<10;i++){const r=await dispatchReceipt(db);sent+=r.sent;if(!r.sent)break}return json({sent})
 }catch{return json({error:'Receipt worker unavailable'},503)}}
 const user=await actor(db,req);if(!user)return json({error:'Sign in required'},401)
 let id,action,recipient,language;try{({id,action,recipient,language}=await req.json())}catch{return json({},400)}
 if(action==='configuration'){const {data:admin}=await db.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle();if(!admin)return json({},403);return json({configured:receiptEmailSettings().configured,testMode:receiptEmailSettings().testOnly,invoiceConfigured:Boolean(invoiceSettings())})}
 if(typeof id!=='string')return json({},400)
 const {data:receipt,error}=await db.from('order_receipts').select('id,user_id,recipient,email_status,email_requested_at').eq('id',id).maybeSingle()
 if(error)return json({error:'Receipt unavailable'},503)
 if(!receipt)return json({},404)
 if(receipt.user_id!==user.id){const {data:admin}=await db.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle();if(!admin)return json({},404)}
 if(action==='send'){
  if(receipt.user_id!==user.id)return json({error:'Only the customer can request receipt email.'},403)
  if(typeof recipient!=='string'||!['en','vi'].includes(language))return json({error:'Check the receipt email.'},400)
  const settings=receiptEmailSettings()
  if(!settings.configured)return json({configured:false,sent:0})
  if(!receiptEmailAllowed(settings,recipient)||(settings.testOnly&&!receiptEmailAllowed(settings,user.email)))return json({error:'Email delivery is currently limited to the store test account.'},403)
  const prepared=await db.rpc('prepare_receipt_email',{p_actor:user.id,p_id:id,p_recipient:recipient,p_language:language})
  if(prepared.error)return json({error:'The receipt email could not be changed. Keep the original address when retrying.'},409)
 }
 if(action!=='send'&&!receipt.email_requested_at)return json({error:'The customer has not requested receipt email.'},409)
 try{return json(await dispatchReceipt(db,id))}catch{return json({error:'Receipt email unavailable'},503)}
})
