import test from 'node:test'
import assert from 'node:assert/strict'
import {edgeHandler} from './edge-harness.mjs'
const invoiceEnv={SEPAY_EINVOICE_ENV:'sandbox',SEPAY_EINVOICE_CLIENT_ID:'test-client',SEPAY_EINVOICE_CLIENT_SECRET:'test-secret',SEPAY_EINVOICE_PROVIDER_ACCOUNT_ID:'test-provider',SEPAY_EINVOICE_TEMPLATE_CODE:'2',SEPAY_EINVOICE_SERIES:'C26TEST'}
function setup({who='owner',status='paid',invoiceStatus='not_requested',tracking=null,shipping=0,attempted=false}={}){
 const receipt={id:'receipt',order_id:'order',user_id:'owner',number:'TEST-SR1',recipient:'',email_status:'no_email',attempts:0,einvoice_status:invoiceStatus,einvoice_tracking:tracking,einvoice_requested_at:attempted?'2026-12-08T00:00:00Z':null,document:{code:'SR1',isTest:true,name:'Test customer',items:[{productId:1,name:'Chair',quantity:2,price:100}],shipping,total:200,payment:{provider:'SePay Sandbox',status:'CAPTURED',amount:200,orderId:'PAY123'}}}
 let claims=0,ensures=0
 const db={auth:{getUser:async()=>({data:{user:who?{id:who,email:'account@example.test'}:null}})},rpc:async(name)=>{
  if(name==='ensure_verified_receipt'){ensures++;return{data:'receipt'}}
  assert.equal(name,'claim_receipt_invoice');claims++
  if(!['not_requested','processing'].includes(receipt.einvoice_status))return{data:[]}
  receipt.einvoice_status='processing';return{data:[structuredClone(receipt)]}
 },from:table=>{let patch;const q={select:()=>q,eq:()=>q,update:value=>{patch=value;return q},maybeSingle:async()=>({data:table==='orders'?{id:'order',user_id:'owner',status}:null}),single:async()=>({data:structuredClone(receipt)}),then:resolve=>{Object.assign(receipt,patch);resolve({error:null})}};return q}}
 return{db,receipt,claims:()=>claims,ensures:()=>ensures}
}
const req=(body={orderId:'order'})=>new Request('https://example.test/order-receipt',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify(body)})
test('receipt reads require an authenticated owner and a paid order; forged browser fields are ignored',async()=>{
 for(const [who,status,expected] of [[null,'paid',401],['other','paid',404],['owner','pending',409]]){
  const s=setup({who,status}),handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db)
  assert.equal((await handle(req({orderId:'order',status:'paid',total:1}))).status,expected);assert.equal(s.ensures(),0)
 }
 const s=setup(),handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db)
 const data=await(await handle(req({orderId:'order',total:1}))).json();assert.equal(data.receipt.document.total,200);assert.equal(data.invoiceConfigured,false);assert.equal(data.emailConfigured,false);assert.equal(data.suggestedEmail,'account@example.test')
})
test('invoice creation uses the verified snapshot, sandbox host and stable order reference',async()=>{
 const s=setup(),calls=[]
 const handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db,{env:invoiceEnv,fetch:async(url,options)=>{calls.push({url,options});return Response.json({success:true,data:url.endsWith('/token')?{access_token:'sandbox-token'}:{tracking_code:'job-1'}})}})
 const data=await(await handle(req({orderId:'order',action:'refresh-invoice',total:999}))).json()
 assert.equal(data.receipt.einvoice_status,'processing');assert.equal(data.receipt.einvoice_tracking,'job-1')
 const payload=JSON.parse(calls[1].options.body);assert.equal(payload.total_amount,200);assert.equal(payload.reference_code,'SR1');assert.equal(payload.is_draft,false);assert.equal(payload.items[0].unit_price,100);assert(!('email' in payload.buyer));assert(calls.every(c=>c.url.startsWith('https://einvoice-api-sandbox.sepay.vn/')))
})
test('production config, unsupported tax template and unknown delivery never create an invoice',async()=>{
 for(const override of [{SEPAY_EINVOICE_ENV:'production'},{SEPAY_EINVOICE_TEMPLATE_CODE:'1'}]){
  const s=setup(),handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db,{env:{...invoiceEnv,...override}})
  const data=await(await handle(req({orderId:'order',action:'refresh-invoice'}))).json();assert.equal(data.invoiceConfigured,false);assert.equal(s.claims(),0)
 }
 const s=setup({shipping:null});let writes=0
 const handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db,{env:invoiceEnv,fetch:async(url)=>{if(!url.endsWith('/token'))writes++;return Response.json({success:true,data:{access_token:'test'}})}})
 await handle(req({orderId:'order',action:'refresh-invoice'}));assert.equal(writes,0);assert.equal(s.receipt.einvoice_status,'manual_review')
})
test('uncertain create cannot issue a duplicate on retry',async()=>{
 const s=setup();let creates=0
 const handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db,{env:invoiceEnv,fetch:async url=>{if(url.endsWith('/token'))return Response.json({success:true,data:{access_token:'test'}});creates++;throw Error('timeout')}})
 await handle(req({orderId:'order',action:'refresh-invoice'}));await handle(req({orderId:'order',action:'refresh-invoice'}));assert.equal(creates,1);assert.equal(s.receipt.einvoice_status,'manual_review')
})
test('only a matching issued provider invoice enables the original PDF download',async()=>{
 for(const kind of ['pending','draft','wrong-amount','failed','issued']){
  const s=setup({invoiceStatus:'processing',tracking:'job-1',attempted:true})
  const handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db,{env:invoiceEnv,fetch:async url=>{
   if(url.endsWith('/token'))return Response.json({success:true,data:{access_token:'test'}})
   if(url.includes('/download?'))return Response.json({success:true,data:{file_type:'pdf',content:btoa('%PDF-1.4\nprovider-original'),file_name:'original.pdf'}})
   return Response.json({success:true,data:{status:kind==='pending'?'Pending':kind==='failed'?'Failed':'Success',invoice:{reference_code:'SR1',total_amount:kind==='wrong-amount'?999:200,status:kind==='draft'?'draft':'issued',invoice_number:'123'}}})
  }})
  const result=await(await handle(req({orderId:'order',action:'refresh-invoice'}))).json()
  assert.equal(result.receipt.einvoice_status,kind==='issued'?'issued':kind==='pending'?'processing':'manual_review')
  const download=await handle(req({orderId:'order',action:'download-invoice'}))
  assert.equal(download.status,kind==='issued'?200:503)
  if(kind==='issued')assert.equal(atob((await download.json()).file.content),'%PDF-1.4\nprovider-original')
 }
})

test('receipt read enables test email only for the matching signed-in account without exposing test recipient',async()=>{
 for(const allowed of [true,false]){
  const s=setup(),env={RESEND_API_KEY:'test-only-key',RECEIPT_FROM_EMAIL:'SEREINE <onboarding@resend.dev>',RECEIPT_TEST_RECIPIENT:allowed?'account@example.test':'store-secret@example.test'}
  const handle=await edgeHandler('../supabase/functions/order-receipt/index.ts',s.db,{env})
  const data=await(await handle(req())).json()
  assert.equal(data.emailConfigured,allowed);assert.equal(data.emailTestMode,allowed)
  assert(!JSON.stringify(data).includes('store-secret@example.test'))
 }
})
