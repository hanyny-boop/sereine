import {PGlite} from '@electric-sql/pglite'
import {readFile,readdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const db=new PGlite(),owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',admin='00000000-0000-4000-8000-000000000003'
const as=who=>db.exec(`select set_config('request.jwt.claim.sub','${who}',false)`)
const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0]
const rejects=async(sql,args,pattern)=>assert.rejects(db.query(sql,args),pattern)
try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);insert into auth.users values('${owner}'),('${other}'),('${admin}');`)
 const dir=new URL('../supabase/migrations/',import.meta.url)
 for(const file of (await readdir(dir)).filter(n=>n.endsWith('.sql')&&!n.includes('reservation_expiry')).sort())await db.exec(await readFile(new URL(file,dir),'utf8'))
 await db.exec(`insert into admin_users(user_id) values('${admin}');update products set active=true,purchase_enabled=true,price_status='confirmed' where id=1;`)
 const customer={name:'Test receipt <name>',phone:'0912345678',email:'receipt@example.test',address:'123 Sample Street, Ho Chi Minh City',checkout_source:'buy_now'},items=[{product_id:1,quantity:1}],delivery={method:'delivery',region:'hcm'}
 const q=(await scalar('select quote_checkout_v3($1,$2) q',[JSON.stringify(items),JSON.stringify(delivery)])).q
 const createSql='select create_order_v3($1,$2,$3,$4,$5,$6,$7) result',request=crypto.randomUUID(),args=[owner,JSON.stringify(customer),JSON.stringify(items),JSON.stringify(delivery),'sepay_sandbox',q.fingerprint,request]
 const {result}=await scalar(createSql,args),id=result.orderId
 assert.equal(result.checkoutSource,'buy_now');assert.equal((await scalar('select checkout_source from orders where id=$1',[id])).checkout_source,'buy_now')
 assert.equal((await scalar(createSql,args)).result.orderId,id)
 await rejects(createSql,[...args.slice(0,1),JSON.stringify({...customer,checkout_source:'cart'}),...args.slice(2)],/REQUEST_CONFLICT/)
 assert.equal((await scalar('select count(*)::int n from order_receipts')).n,0)
 await db.query('select settle_sandbox_order($1,$2,$3,$4,$5)',[id,result.total,'test-event','paid','{}'])
 await db.query('select settle_sandbox_order($1,$2,$3,$4,$5)',[id,result.total,'test-event','paid','{}'])
 assert.equal((await scalar('select count(*)::int n from order_receipts')).n,0,'No receipt without matching captured gateway evidence')
 assert.equal((await scalar('select ensure_verified_receipt($1) id',[id])).id,null)
 // Provider provenance is taken from stored server events, not browser input.
 await db.query("insert into payment_events(id,order_id,payload) values($1,$2,$3)",["verified-receipt-event",id,JSON.stringify({provider:'sepay_sandbox',status:'CAPTURED',invoice:result.code,amount:result.total,order_id:'PAY-VERIFIED'})])
 await db.query('select ensure_verified_receipt($1)',[id])
 let receipt=await scalar('select * from order_receipts where order_id=$1',[id]);assert.equal(receipt.document.total,result.total);assert.equal(receipt.document.items.length,1);assert.equal(receipt.email_status,'pending');assert.equal(receipt.document.payment.orderId,'PAY-VERIFIED');assert.equal(receipt.document.payment.amount,result.total)
 assert.equal(receipt.email_requested_at,null)
 assert.equal((await db.query('select * from claim_receipt($1)',[receipt.id])).rows.length,0,'An email address is not consent')
 await rejects('select prepare_receipt_email($1,$2,$3,$4)',[admin,receipt.id,'admin@example.test','en'],/RECEIPT_NOT_FOUND/)
 const original=structuredClone(receipt.document)
 await db.query("update products set name='A changed catalogue title' where id=1")
 await db.query('select ensure_verified_receipt($1)',[id]);assert.deepEqual((await scalar('select document from order_receipts where id=$1',[receipt.id])).document,original)
 await rejects('select prepare_receipt_email($1,$2,$3,$4)',[other,receipt.id,'other@example.test','vi'],/RECEIPT_NOT_FOUND/)
 await rejects('select prepare_receipt_email($1,$2,$3,$4)',[owner,receipt.id,'invalid','vi'],/INVALID_RECEIPT_EMAIL/)
 await db.query('select prepare_receipt_email($1,$2,$3,$4)',[owner,receipt.id,'updated@example.test','vi'])
 assert.equal((await scalar('select recipient from order_receipts where id=$1',[receipt.id])).recipient,'updated@example.test')
 assert((await scalar('select email_requested_at from order_receipts where id=$1',[receipt.id])).email_requested_at)
 assert.equal((await db.query('select * from claim_receipt($1,true)',[receipt.id])).rows.length,0)
 const job=await db.query('select * from claim_receipt_invoice($1)',[receipt.id]);assert.equal(job.rows.length,1)
 assert.equal((await db.query('select * from claim_receipt_invoice($1)',[receipt.id])).rows.length,0)

 await as(other);await rejects('select request_after_sales($1,$2,$3,$4)',[crypto.randomUUID(),id,'return','The piece has arrived damaged.'],/ORDER_NOT_FOUND/)
 await as(owner);await rejects('select request_after_sales($1,$2,$3,$4)',[crypto.randomUUID(),id,'return','The piece has arrived damaged.'],/DELIVERY_REQUIRED/)
 await db.query("update orders set fulfillment_status='delivered' where id=$1",[id])
 const claim=crypto.randomUUID()
 await rejects('select request_after_sales($1,$2,$3,$4)',[crypto.randomUUID(),id,'warranty','#999999 · Not an ordered piece'],/CHECK_REQUEST_DETAILS/)
 const warranty=[claim,id,'warranty','#1 · Broken furniture leg']
 await db.query('select request_after_sales($1,$2,$3,$4)',warranty)
 await db.query('select request_after_sales($1,$2,$3,$4)',warranty)
 await as(admin)
 for(const [rev,state] of ['reviewing','approved','awaiting_return','received','resolved'].entries()){
  await db.query('select admin_after_sales($1,$2,$3,$4,$5,$6,$7)',[claim,rev,state,'Service update '+rev,0,'TEST-SERVICE',true])
 }
 await as(owner)
 assert.equal((await scalar('select count(*)::int n from after_sales_events where case_id=$1',[claim])).n,6)
 assert.equal((await scalar('select status from after_sales_cases where id=$1',[claim])).status,'resolved')
 const caseId=crypto.randomUUID(),requestArgs=[caseId,id,'return','The piece has arrived damaged.']
 await db.query('select request_after_sales($1,$2,$3,$4)',requestArgs);await db.query('select request_after_sales($1,$2,$3,$4)',requestArgs)
 await rejects('select request_after_sales($1,$2,$3,$4)',[crypto.randomUUID(),id,'warranty','Please inspect this item.'],/REQUEST_ALREADY_OPEN/)
 await rejects('select admin_after_sales($1,0,$2,$3)',[caseId,'reviewing','We are reviewing.'],/ADMIN_REQUIRED/)
 await as(admin)
 await rejects('select admin_after_sales($1,0,$2,$3)',[caseId,'refunded','Refund done.'],/INVALID_CASE_TRANSITION/)
 const change=async(rev,status,amount=0,ref='',confirmed=false)=>db.query('select admin_after_sales($1,$2,$3,$4,$5,$6,$7)',[caseId,rev,status,'Customer-visible test update.',amount,ref,confirmed])
 await change(0,'reviewing');await assert.rejects(change(0,'approved'),/REQUEST_CHANGED/);await change(1,'approved');await change(2,'awaiting_return');await change(3,'received');await assert.rejects(change(4,'refund_processing',result.total+1),/REFUND_AMOUNT_INVALID/);await change(4,'refund_processing',result.total)
 await assert.rejects(change(5,'refunded',result.total),/REFUND_CONFIRMATION_REQUIRED/);await change(5,'refunded',result.total,'SANDBOX-REFUND',true)
 await assert.rejects(change(6,'refunded',result.total,'duplicate',true),/INVALID_CASE_TRANSITION/)
 assert.equal((await scalar('select count(*)::int n from after_sales_events where case_id=$1',[caseId])).n,7)
 await as(owner);await rejects('select withdraw_after_sales($1,6)',[caseId],/REQUEST_LOCKED/)
 // RLS keeps another customer's case and receipt private.
 await as(other);await db.exec('set role authenticated');assert.equal((await scalar('select count(*)::int n from after_sales_cases')).n,0);assert.equal((await scalar('select count(*)::int n from order_receipts')).n,0);await db.exec('reset role')
 await as(admin);const priorPromo=await scalar('select config from store_promotions');const promo=await scalar('select start_monthly_promotion(0) p');assert.equal(promo.p.percent,10);assert.deepEqual(promo.p.productIds,priorPromo.config.productIds);assert.equal(promo.p.productIds.length,12)
 assert.equal((await scalar("select ((($1::timestamptz at time zone 'Asia/Ho_Chi_Minh')+interval '1 month') at time zone 'Asia/Ho_Chi_Minh')=$2::timestamptz ok",[promo.p.startsAt,promo.p.endsAt])).ok,true)
 await as(owner);await rejects('select start_monthly_promotion(1)',[],/ADMIN_REQUIRED/)
 const claimed=await db.query('select * from claim_receipt($1)',[receipt.id]);assert.equal(claimed.rows.length,1);await rejects('select prepare_receipt_email($1,$2,$3,$4)',[owner,receipt.id,'changed@example.test','vi'],/RECEIPT_EMAIL_LOCKED/);assert.equal((await db.query('select * from claim_receipt($1)',[receipt.id])).rows.length,0)
 await db.query("update order_receipts set locked_until=now()-interval '1 minute',first_attempt_at=now()-interval '24 hours' where id=$1",[receipt.id]);await db.query('select * from claim_receipt($1)',[receipt.id]);assert.equal((await scalar('select email_status from order_receipts where id=$1',[receipt.id])).email_status,'manual_review')
 // Real-mode ledger is tested locally only: multiple partial refunds cannot exceed the paid total.
 const args2=[...args];args2[6]=crypto.randomUUID();const second=(await scalar(createSql,args2)).result
 await db.query('select settle_sandbox_order($1,$2,$3,$4,$5)',[second.orderId,second.total,'test-event-2','paid','{}'])
 await db.query("update orders set fulfillment_status='delivered',is_test=false where id=$1",[second.orderId])
 const firstAmount=Math.floor(second.total/2)
 for(const [index,amount] of [[0,firstAmount],[1,second.total-firstAmount]]){
  const cid=crypto.randomUUID();await as(owner);await db.query('select request_after_sales($1,$2,$3,$4)',[cid,second.orderId,'refund','Please review a partial refund.']);await as(admin)
  const step=(rev,status,money=0)=>db.query('select admin_after_sales($1,$2,$3,$4,$5,$6,$7)',[cid,rev,status,'Local database verification only.',money,'TEST-PARTIAL-'+index,true])
  await step(0,'reviewing');await step(1,'approved')
  if(index===1)await assert.rejects(step(2,'refund_processing',amount+1),/REFUND_AMOUNT_INVALID/)
  await step(2,'refund_processing',amount)
  await rejects('select admin_commerce_action($1,$2,$3)',[admin,'confirm-refund',JSON.stringify({id:second.orderId})],/USE_AFTER_SALES_CASE/)
  await step(3,'refunded',amount)
  assert.equal((await scalar('select refund_status from orders where id=$1',[second.orderId])).refund_status,index===0?'partial':'refunded')
 }
 await as(owner);await rejects('select request_after_sales($1,$2,$3,$4)',[crypto.randomUUID(),second.orderId,'refund','Cannot refund more than paid.'],/ORDER_NOT_ELIGIBLE/)
 await as(admin);await db.query("update order_receipts set email_status='retry',attempts=8,first_attempt_at=now(),locked_until=now()-interval '1 minute' where id=$1",[receipt.id]);assert.equal((await db.query('select * from claim_receipt($1)',[receipt.id])).rows.length,0);assert.equal((await scalar('select email_status from order_receipts where id=$1',[receipt.id])).email_status,'manual_review')
 const domestic={method:'delivery',region:'domestic',ward:123,address:'12 Example Street, Test Ward, City',ghnFee:23000}
 const rate=async d=>(await scalar('select quote_checkout_v3($1,$2) q',[JSON.stringify(items),JSON.stringify(d)])).q
 const priced=await rate(domestic)
 assert.equal(priced.finalTotal,priced.merchandiseTotal+23000)
 assert.notEqual(priced.fingerprint,(await rate({...domestic,ward:124})).fingerprint)
 const place=d=>scalar(createSql,[owner,JSON.stringify({...customer,address:d.address}),JSON.stringify(items),JSON.stringify(d),'sepay_sandbox',priced.fingerprint,crypto.randomUUID()])
 assert.equal((await place({...domestic,ghnFee:26000})).result.code,'PRICE_CHANGED')
 const shipped=(await place(domestic)).result
 assert.equal(shipped.total,priced.finalTotal)
 assert.equal(shipped.shippingFee,23000)
 await db.query('select settle_sandbox_order($1,$2,$3,$4,$5)',[shipped.orderId,shipped.total,'ghn-test','paid','{}'])
 await db.query("insert into payment_events(id,order_id,payload) values($1,$2,$3)",['ghn-evidence',shipped.orderId,JSON.stringify({provider:'sepay_sandbox',status:'CAPTURED',invoice:shipped.code,amount:shipped.total,order_id:'PAY-GHN'})])
 await db.query('select ensure_verified_receipt($1)',[shipped.orderId])
 const doc=(await scalar('select document from order_receipts where order_id=$1',[shipped.orderId])).document
 assert.equal(doc.shipping,23000)
 assert.equal(doc.total,priced.finalTotal)
 const terms={purchase:'',cancellation:'',returns:'',refunds:'',exchanges:'',warranty:'',warranty_days:90,return_days:7,exchange_days:10}
 const save=values=>db.query('select save_care_policies((select revision from care_policies where id),$1)',[JSON.stringify(values)])
 await save(terms)
 assert.equal((await scalar('select warranty_days from care_policies where id',[])).warranty_days,90)
 await assert.rejects(save({...terms,return_days:-1}),/check constraint/)
 console.log('PASS: quick purchase origin, idempotency, verified immutable receipts, ownership/RLS, after-sales transitions, over-refund protection, admin permissions, month scheduling and leased email queue.')
}finally{await db.close()}
