// Official SePay eInvoice API. Sandbox is deliberately fixed: this integration
// cannot issue a production/tax invoice, even if a secret is misconfigured.
const BASE='https://einvoice-api-sandbox.sepay.vn'
export function invoiceSettings(){
 const env=(name:string)=>Deno.env.get('SEPAY_EINVOICE_'+name)||''
 const config={client:env('CLIENT_ID'),secret:env('CLIENT_SECRET'),provider:env('PROVIDER_ACCOUNT_ID'),template:env('TEMPLATE_CODE'),series:env('SERIES')}
 // Only a configured sales-invoice template is supported. VAT rates and seller
 // details must never be invented from the retail price or product photograph.
 return env('ENV')==='sandbox'&&Object.values(config).every(Boolean)&&config.template==='2'?config:null
}
async function invoiceApi(){
 const config=invoiceSettings();if(!config)throw Error('EINVOICE_NOT_CONFIGURED')
 const response=await fetch(BASE+'/v1/token',{method:'POST',headers:{Authorization:'Basic '+btoa(config.client+':'+config.secret)},signal:AbortSignal.timeout(10000)})
 const auth=await response.json();if(!response.ok||!auth.success||!auth.data?.access_token)throw Error('EINVOICE_AUTH_FAILED')
 return {config,request:async(path:string,body?:unknown)=>{
  const r=await fetch(BASE+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+auth.data.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)})
  const data=await r.json();if(!r.ok||data.success!==true){const e:any=Error('EINVOICE_PROVIDER_ERROR');e.status=r.status;throw e}return data.data
 }}
}
export function invoicePayload(receipt:any,config:any,now=new Date()){
 const d=receipt.document;
 if(d.isTest!==true||d.payment?.status!=='CAPTURED'||Number(d.payment.amount)!==Number(d.total))throw Error('PAYMENT_NOT_VERIFIED')
 const items=(d.items||[]).map((i:any,index:number)=>{
  if(!Number.isSafeInteger(i.quantity)||i.quantity<1||!Number.isSafeInteger(i.price)||i.price<0)throw Error('INVALID_INVOICE_TOTAL')
  return {line_number:index+1,line_type:1,item_code:String(i.productId),item_name:i.name||'Product '+i.productId,unit:'cái',quantity:i.quantity,unit_price:i.price}
 })
 if(!items.length||!Number.isSafeInteger(d.shipping)||d.shipping<0)throw Error('INVOICE_DELIVERY_NOT_CONFIRMED')
 if(d.shipping>0)items.push({line_number:items.length+1,line_type:1,item_code:'DELIVERY',item_name:'Phí giao hàng',unit:'lần',quantity:1,unit_price:d.shipping})
 if(items.reduce((sum:number,i:any)=>sum+i.quantity*i.unit_price,0)!==d.total)throw Error('INVALID_INVOICE_TOTAL')
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now)
 return {provider_account_id:config.provider,template_code:config.template,invoice_series:config.series,issued_date:date,currency:'VND',
  reference_code:d.code,payment_method:'CK',is_draft:false,buyer:{type:'personal',name:d.name},items,total_amount:d.total,
  notes:'SEREINE · SePay Sandbox · Test document only. No real payment or tax invoice.'}
}
function checkedInvoice(data:any,receipt:any){
 if(data?.reference_code!==receipt.document.code||Number(data?.total_amount)!==receipt.document.total)throw Error('EINVOICE_MISMATCH')
 if(data.status!=='issued')throw Error('EINVOICE_NOT_ISSUED')
 return {reference_code:data.reference_code,invoice_number:data.invoice_number,issued_date:data.issued_date,status:data.status,total_amount:Number(data.total_amount)}
}
export async function syncReceiptInvoice(db:any,id:string){
 if(!invoiceSettings())return
 const {data:rows,error}=await db.rpc('claim_receipt_invoice',{p_id:id});if(error)throw Error('EINVOICE_QUEUE_UNAVAILABLE')
 const receipt=rows?.[0];if(!receipt)return
 const save=async(values:any)=>{const result=await db.from('order_receipts').update({...values,einvoice_locked_until:null}).eq('id',id);if(result.error)throw Error('EINVOICE_SAVE_FAILED')}
 let started=Boolean(receipt.einvoice_requested_at)
 try{
  const api=await invoiceApi()
  if(!receipt.einvoice_tracking){
   if(started){
    // A timed-out create may already have succeeded. Look up the immutable
    // reference; never issue a second document just because a response was lost.
    const existing=checkedInvoice(await api.request('/v1/invoices/'+encodeURIComponent(receipt.document.code)),receipt)
    await save({einvoice_status:'issued',einvoice_data:existing});return
   }
   const payload=invoicePayload(receipt,api.config)
   const marked=await db.from('order_receipts').update({einvoice_requested_at:new Date().toISOString()}).eq('id',id)
   if(marked.error)throw Error('EINVOICE_SAVE_FAILED');started=true
   const created=await api.request('/v1/invoices/create',payload)
   if(!created?.tracking_code)throw Error('EINVOICE_TRACKING_MISSING')
   await save({einvoice_tracking:created.tracking_code});return
  }
  const result=await api.request('/v1/invoices/create/check/'+encodeURIComponent(receipt.einvoice_tracking))
  if(result.status==='Pending'){await save({einvoice_status:'processing'});return}
  if(result.status!=='Success'){await save({einvoice_status:'manual_review'});return}
  let invoice;try{invoice=checkedInvoice(result.invoice,receipt)}catch{await save({einvoice_status:'manual_review'});return}
  await save({einvoice_status:'issued',einvoice_data:invoice})
 }catch{
  // Polling a known job is safe to retry. An uncertain create or invalid
  // configuration requires review rather than another issuance request.
  await save({einvoice_status:receipt.einvoice_tracking?'processing':'manual_review'})
 }
}
export async function downloadInvoice(receipt:any,type='pdf'){
 if(receipt.einvoice_status!=='issued'||!receipt.einvoice_data)throw Error('EINVOICE_NOT_READY')
 if(!['pdf','xml'].includes(type))throw Error('INVALID_DOCUMENT_TYPE')
 const api=await invoiceApi(),ref=receipt.einvoice_tracking||receipt.einvoice_data.reference_code
 const data=await api.request('/v1/invoices/'+encodeURIComponent(ref)+'/download?type='+type)
 if(data?.file_type!==type||typeof data.content!=='string'||data.content.length>14000000)throw Error('EINVOICE_FILE_INVALID')
 if(type==='pdf'&&!data.content.startsWith('JVBER'))throw Error('EINVOICE_FILE_INVALID')
 return {content:data.content,file_name:`SePay-Sandbox-${receipt.document.code}.${type}`,file_type:type}
}
