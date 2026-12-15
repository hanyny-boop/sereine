import {receiptEmailAllowed,receiptEmailSettings} from './receipt-email-settings.ts'
import {receiptHtml,receiptText} from '../../../src/receipt-document.js'
import vietnamese from '../../../src/locales/vi.json' with {type:'json'}
import {downloadInvoice,invoiceSettings,syncReceiptInvoice} from './einvoice.ts'
export async function dispatchReceipt(db:any,id:string|null=null){
 const settings=receiptEmailSettings(),{key,from}=settings
 if(!settings.configured)return {configured:false,sent:0}
 if(settings.testOnly){
  // No general queue draining while the store is testing its sender.
  if(!id)return {configured:true,sent:0}
  const {data:queued,error}=await db.from('order_receipts').select('recipient').eq('id',id).maybeSingle()
  if(error)throw Error('Receipt queue unavailable')
  if(!receiptEmailAllowed(settings,queued?.recipient))return {configured:true,sent:0,restricted:true}
 }
 const {data,error}=await db.rpc('claim_receipt',{p_id:id,p_require_invoice:Boolean(invoiceSettings())});if(error)throw Error('Receipt queue unavailable')
 const receipt=data?.[0];if(!receipt)return {configured:true,sent:0}
 try{
  if(!receiptEmailAllowed(settings,receipt.recipient))throw Error('Receipt recipient is not enabled')
  let attachment=receipt.email_attachment
  if(receipt.einvoice_status==='issued'&&!attachment){
   const file=await downloadInvoice(receipt);attachment={filename:file.file_name,content:file.content}
   const saved=await db.from('order_receipts').update({email_attachment:attachment}).eq('id',receipt.id).eq('attempts',receipt.attempts).eq('email_status','sending')
   if(saved.error)throw Error('Receipt attachment could not be saved')
  }
  const language=receipt.email_language||'en',translate=(value:string)=>language==='vi'?(vietnamese as Record<string,string>)[value]||value:value
  const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':`sereine-receipt-${receipt.id}`},body:JSON.stringify({from,to:[receipt.recipient],subject:`SEREINE · ${receipt.document.isTest===false?(language==='vi'?'Biên nhận thanh toán':'Payment receipt'):language==='vi'?'Biên lai thanh toán thử nghiệm':'Test payment receipt'} ${receipt.number}`,html:receiptHtml(receipt,{language,translate}),text:receiptText(receipt,{language,translate}),...(attachment?{attachments:[attachment]}:{})})})
  if(!response.ok)throw Error('Email provider unavailable')
  const result=await response.json();if(!result.id)throw Error('Email confirmation missing')
  const updated=await db.from('order_receipts').update({email_status:'sent',provider_id:result.id,sent_at:new Date().toISOString(),locked_until:null}).eq('id',receipt.id).eq('attempts',receipt.attempts).eq('email_status','sending')
  if(updated.error)throw Error('Receipt status could not be saved')
  return {configured:true,sent:1}
 }catch{
  await db.from('order_receipts').update({email_status:'retry',locked_until:new Date(Date.now()+300000).toISOString()}).eq('id',receipt.id).eq('attempts',receipt.attempts).eq('email_status','sending')
  return {configured:true,sent:0,retry:true}
 }
}

export async function notifyOrderReceipt(db:any,orderId:string){
 // Email delivery must never make a verified payment fail or retry.
 try{
  const ensured=await db.rpc('ensure_verified_receipt',{p_order_id:orderId});if(ensured.error||!ensured.data)return
  // An invoice provider outage must not prevent a receipt or email from being available.
  try{await syncReceiptInvoice(db,ensured.data)}catch{}
  // Creating/viewing a paid receipt never requests email delivery.
  // Only the explicit receipt-mail send action records customer consent.
 }catch{}
}

export function queueOrderReceipt(db:any,orderId:string){
 const work=notifyOrderReceipt(db,orderId)
 // Supabase keeps this background job alive after the payment response returns.
 const runtime=(globalThis as any).EdgeRuntime
 if(runtime?.waitUntil){runtime.waitUntil(work);return Promise.resolve()}
 return work
}
