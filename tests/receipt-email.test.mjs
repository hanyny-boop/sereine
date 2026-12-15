import assert from 'node:assert/strict'
import test from 'node:test'
import {edgeHandler} from './edge-harness.mjs'
const emailEnv={RESEND_API_KEY:'test-only-key',RECEIPT_FROM_EMAIL:'SEREINE <receipts@example.test>'}
function setup({who='owner',admin=false,status='pending',saveFails=false,requested=true,userEmail='buyer@example.test'}={}){
 const receipt={id:'receipt-1',user_id:'owner',recipient:'buyer@example.test',number:'TEST-SR1',document:{name:'Test customer',code:'SR1',items:[],total:100,isTest:true},email_status:status,email_requested_at:requested?'2026-12-08T00:00:00Z':null,attempts:0}
 let claims=0,updates=[]
 const db={auth:{getUser:async()=>who?{data:{user:{id:who,email:userEmail}}}:{data:{user:null},error:{}}},rpc:async(name,args)=>{if(name==='prepare_receipt_email'){receipt.recipient=args.p_recipient;receipt.email_language=args.p_language;receipt.email_requested_at=new Date().toISOString();return{error:null}}assert.equal(name,'claim_receipt');claims++;if(!receipt.email_requested_at||!['pending','retry'].includes(receipt.email_status))return {data:[]};receipt.email_status='sending';receipt.attempts++;return {data:[{...receipt}]}},from:table=>{let patch;const query={select:()=>query,eq:()=>query,update:value=>{patch=value;return query},maybeSingle:async()=>({data:table==='admin_users'?(admin?{user_id:who}:null):receipt}),then:resolve=>{updates.push(patch);if(saveFails&&patch.email_status==='sent')return resolve({error:{message:'save failure'}});Object.assign(receipt,patch);resolve({error:null})}};return query}}
 return {db,receipt,claims:()=>claims,updates}
}
const request=(body={id:'receipt-1'},token='user-token')=>new Request('https://example.test/receipt-mail',{method:'POST',headers:token?{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}:{},body:JSON.stringify(body)})
test('receipt email endpoint rejects unauthenticated and other customers before claiming or sending',async()=>{
 for(const who of [null,'other']){const s=setup({who});const handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:emailEnv});const res=await handle(request());assert.equal(res.status,who?404:401);assert.equal(s.claims(),0)}
})
test('unconfigured email services leave receipt queued without pretending it was sent',async()=>{
 const s=setup(),handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db);assert.deepEqual(await(await handle(request())).json(),{configured:false,sent:0});assert.equal(s.claims(),0);assert.equal(s.receipt.email_status,'pending')
})
test('owner delivery uses stored recipient and a stable idempotency key, sent receipts cannot resend',async()=>{
 const s=setup(),sent=[];const handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:emailEnv,fetch:async(url,options)=>{sent.push({url,options});return Response.json({id:'provider-1'})}})
 assert.equal((await(await handle(request({id:'receipt-1',recipient:'attacker@example.test'}))).json()).sent,1)
 assert.equal(JSON.parse(sent[0].options.body).to[0],'buyer@example.test');assert.equal(sent[0].options.headers['Idempotency-Key'],'sereine-receipt-receipt-1');assert.equal(s.receipt.email_status,'sent')
 assert.equal((await(await handle(request())).json()).sent,0);assert.equal(sent.length,1)
})
test('network failure schedules retry and reuses the provider key after a lost database acknowledgement',async()=>{
 const s=setup({saveFails:true}),keys=[];let failNetwork=true
 const handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:emailEnv,fetch:async(_,options)=>{keys.push(options.headers['Idempotency-Key']);if(failNetwork){failNetwork=false;throw Error('offline')}return Response.json({id:'provider-1'})}})
 for(let i=0;i<2;i++){const data=await(await handle(request())).json();assert.equal(data.sent,0);assert.equal(data.retry,true);assert.equal(s.receipt.email_status,'retry')}
 assert.equal(keys[0],keys[1]);assert(s.receipt.locked_until)
})
test('email configuration check is admin-only and never reveals secrets',async()=>{
 const s=setup(),handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:emailEnv});assert.equal((await handle(request({action:'configuration'}))).status,403)
 const a=setup({who:'admin',admin:true}),adminHandle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',a.db,{env:emailEnv});assert.deepEqual(await(await adminHandle(request({action:'configuration'}))).json(),{configured:true,testMode:false,invoiceConfigured:false})
})
test('email failures never turn a verified payment into an error',async()=>{
 const query={select:()=>query,eq:()=>query,maybeSingle:async()=>{throw Error('receipt database down')},single:async()=>({data:{status:'paid',order_state:'confirmed'}})}
 const db={rpc:async()=>({data:0}),from:table=>table==='orders'?{...query,select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{id:'order',status:'paid',order_state:'confirmed',commerce_version:3,payment_mode:'sepay_sandbox',total:100}})}),single:query.single})})}:query}
 const handle=await edgeHandler('../supabase/functions/payment-status/index.ts',db,{env:emailEnv})
 const response=await handle(new Request('https://example.test?id=order&token=test-token'));assert.equal(response.status,200);assert.equal((await response.json()).status,'paid')
})

test('saved email alone cannot send; only the owner explicit send action requests delivery',async()=>{
 const s=setup({requested:false}),sent=[]
 const handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:emailEnv,fetch:async(_,options)=>{sent.push(JSON.parse(options.body));return Response.json({id:'provider-opt-in'})}})
 assert.equal((await handle(request())).status,409);assert.equal(s.claims(),0);assert.equal(sent.length,0)
 const res=await handle(request({id:'receipt-1',action:'send',recipient:'confirmed@example.test',language:'vi'}))
 assert.equal((await res.json()).sent,1);assert(s.receipt.email_requested_at);assert.equal(sent[0].to[0],'confirmed@example.test')
 assert.match(sent[0].html,/Biên lai/);assert.match(sent[0].text,/SEREINE/)
 assert.equal((await(await handle(request({id:'receipt-1',action:'send',recipient:'confirmed@example.test',language:'vi'}))).json()).sent,0);assert.equal(sent.length,1)
})
test('admin cannot initiate customer email consent; worker skips receipts without a request',async()=>{
 const s=setup({who:'admin',admin:true,requested:false})
 const handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:{...emailEnv,RECEIPT_WORKER_SECRET:'test-worker'}})
 assert.equal((await handle(request({id:'receipt-1',action:'send',recipient:'buyer@example.test',language:'en'}))).status,403)
 assert.equal((await(await handle(request({},'test-worker'))).json()).sent,0)
 assert.equal(s.receipt.email_requested_at,null)
})
test('verified payment creates a receipt without automatically sending email',async()=>{
 const calls=[]
 const order={id:'order',status:'paid',order_state:'confirmed',commerce_version:3,payment_mode:'sepay_sandbox',total:100}
 const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:order}),single:async()=>({data:order})}
 const db={rpc:async name=>{calls.push(name);return{data:name==='ensure_verified_receipt'?'receipt':0}},from:()=>query}
 const handle=await edgeHandler('../supabase/functions/payment-status/index.ts',db,{env:emailEnv,fetch:()=>{throw Error('Email must not be sent')}})
 assert.equal((await handle(new Request('https://example.test?id=order&token=test-token'))).status,200)
 assert(calls.includes('ensure_verified_receipt'));assert(!calls.includes('claim_receipt'))
})

const testSenderEnv={...emailEnv,RECEIPT_FROM_EMAIL:'SEREINE <onboarding@resend.dev>',RECEIPT_TEST_RECIPIENT:'owner@example.test'}
test('Resend test sender is fail-closed without an explicit test recipient',async()=>{
 const s=setup({requested:false}),handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:{...testSenderEnv,RECEIPT_TEST_RECIPIENT:''}})
 const res=await handle(request({id:'receipt-1',action:'send',recipient:'buyer@example.test',language:'en'}))
 assert.deepEqual(await res.json(),{configured:false,sent:0});assert.equal(s.claims(),0);assert.equal(s.receipt.email_requested_at,null)
})
test('test sender blocks other accounts and recipient edits before recording consent',async()=>{
 for(const [userEmail,recipient] of [['buyer@example.test','owner@example.test'],['owner@example.test','buyer@example.test']]){
  const s=setup({requested:false,userEmail}),handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:testSenderEnv})
  assert.equal((await handle(request({id:'receipt-1',action:'send',recipient,language:'en'}))).status,403)
  assert.equal(s.claims(),0);assert.equal(s.receipt.email_requested_at,null)
 }
})
test('test account can explicitly send to its own address but test worker does not drain customer queue',async()=>{
 const s=setup({requested:false,userEmail:'owner@example.test'}),sent=[]
 const handle=await edgeHandler('../supabase/functions/receipt-mail/index.ts',s.db,{env:{...testSenderEnv,RECEIPT_WORKER_SECRET:'test-worker'},fetch:async(_,options)=>{sent.push(JSON.parse(options.body));return Response.json({id:'test-provider'})}})
 assert.equal((await(await handle(request({id:'receipt-1',action:'send',recipient:' Owner@Example.Test ',language:'vi'}))).json()).sent,1)
 assert.equal(sent.length,1)
 const other=setup(),worker=await edgeHandler('../supabase/functions/receipt-mail/index.ts',other.db,{env:{...testSenderEnv,RECEIPT_WORKER_SECRET:'test-worker'}})
 assert.equal((await(await worker(request({},'test-worker'))).json()).sent,0);assert.equal(other.claims(),0)
 assert.equal((await(await worker(request())).json()).restricted,true);assert.equal(other.claims(),0)
})
