import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {edgeHandler} from './edge-harness.mjs'

const rpcFile=new URL('../supabase/migrations/202612090001_admin_order_search.sql',import.meta.url)
test('admin search: complete dataset, literal input, Vietnamese names, stages, dates and private access',async()=>{
 const db=new PGlite()
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create table orders(id uuid primary key, payment_code text,customer_name text,customer_email text,customer_phone text,
   order_state text default 'confirmed', status text default 'paid',fulfillment_status text default 'unconfirmed',
   customer_cancellation_locked boolean default false,expires_at timestamptz,is_test boolean default true,created_at timestamptz default now());
   grant select on orders to service_role;
   insert into orders(id,payment_code,customer_name,customer_email,customer_phone,created_at)
    select lpad(i::text,32,'0')::uuid,'SR'||i,'Trần Hằng Ny','shop'||i||'@example.test','090 123 4567','2026-12-08T17:00:00Z'::timestamptz+i*interval '1 second' from generate_series(1,220) i;
   update orders set status='paid',order_state='cancelled' where payment_code='SR1';
   update orders set fulfillment_status='processing',customer_cancellation_locked=true where payment_code='SR2';
   update orders set fulfillment_status='shipped' where payment_code='SR3';
   update orders set fulfillment_status='delivered',is_test=false where payment_code='SR4';
   update orders set status='pending',order_state='awaiting_payment',expires_at=now()-interval '1 hour' where payment_code='SR5';
   update orders set order_state='payment_review' where payment_code='SR6';
   update orders set status='failed' where payment_code='SR7';
   update orders set fulfillment_status='on_hold' where payment_code='SR8';`)
  await db.exec(await readFile(rpcFile,'utf8'))
  const search=async(q='',stage='all',pay='all',kind='all',from=null,until=null)=> (await db.query('select payment_code from admin_search_orders($1,$2,$3,$4,$5,$6) order by created_at desc,id desc',[q,stage,pay,kind,from,until])).rows.map(x=>x.payment_code)
  assert.equal((await search()).length,220)
  assert.equal((await search('hang ny')).length,220)
  assert.equal((await search('HẰNG NY')).length,220)
  assert.equal((await search('090123')).length,220)
  assert.deepEqual(await search('shop219@example.test'),['SR219'])
  assert.deepEqual(await search('00000000-0000-0000-0000-000000000219'),['SR219'])
  for(const query of ['%', '_', '*', `x') or true --`, 'paid),is_test.eq.false']) assert.equal((await search(query)).length,0)
  for(const [stage,code] of [['cancelled','SR1'],['preparing','SR2'],['shipped','SR3'],['delivered','SR4'],['expired','SR5'],['payment_review','SR6'],['failed','SR7'],['on_hold','SR8']]) assert.deepEqual(await search('',stage),[code])
  assert.equal((await search('','confirmation')).length,212,'paid alone is not delivery confirmation; expired/failed orders excluded')
  assert.deepEqual(await search('','cancelled','paid'),['SR1'],'paid cancelled orders retain payment history')
  assert.deepEqual(await search('','delivered','paid','real'),['SR4'])
  assert.deepEqual(await search('','delivered','paid','test'),[])
  assert.equal((await search('','all','all','all','2026-12-08T17:00:00Z','2026-12-09T17:00:00Z')).length,220)
  assert.equal((await search('','all','all','all',null,'2026-12-08T17:00:00Z')).length,0)
  assert.equal((await db.query('select * from admin_search_orders() order by created_at desc,id desc limit 100 offset 200')).rows.length,20)
  for(const role of ['anon','authenticated']){
   await db.exec(`set role ${role}`)
   await assert.rejects(db.query('select * from public.admin_search_orders()'),/permission denied/)
   await db.exec('reset role')
  }
  await db.exec('set role service_role')
  assert.equal((await db.query('select * from public.admin_search_orders()')).rows.length,220)
 }finally{await db.close()}
})

test('order endpoint enforces admin access, validates filters, binds text and paginates after search',async()=>{
 const calls=[];let who='admin'
 const query={eq:(...x)=>{calls.push(['eq',...x]);return query},select:x=>{calls.push(['select',x]);return query},order:(...x)=>{calls.push(['order',...x]);return query},range:async(...x)=>{calls.push(['range',...x]);return {data:[{payment_code:'SR201'}],count:205}}}
 const db={auth:{getUser:async()=>({data:{user:who?{id:who}:null}})},from:table=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:who==='admin'?{user_id:who}:null})})})}),rpc:(...x)=>{calls.push(['rpc',...x]);return query}}
 const handler=await edgeHandler('../supabase/functions/admin-api/index.ts',db)
 const req=(filters={},page=1)=>handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer example'},body:JSON.stringify({action:'orders',filters,page})}))
 for(const account of ['', 'customer']){who=account;assert.equal((await req()).status,account?403:401)}assert.equal(calls.length,0);who='admin'
 for(const filters of [null,[],{query:3},{query:'x'.repeat(121)},{stage:'hack'},{payment:'unknown'},{kind:'anything'},{from:'2026-02-30'},{from:'2026-12-10',to:'2026-12-09'}]) assert.equal((await req(filters)).status,400)
 for(const page of [0,1.5,1000001,'x']) assert.equal((await req({},page)).status,400)
 const response=await req({query:`x'),is_test.eq.false`,stage:'delivered',payment:'paid',kind:'real',from:'2026-12-09',to:'2026-12-09'},3)
 assert.equal(response.status,200)
 assert.deepEqual(await response.json(),{data:{rows:[{payment_code:'SR201'}],total:205,page:3,pageSize:100}})
 assert.equal(calls[0][1],'admin_search_orders');assert.equal(calls[0][2].p_query,`x'),is_test.eq.false`)
 assert.equal(calls[0][2].p_from,'2026-12-08T17:00:00.000Z');assert.equal(calls[0][2].p_until,'2026-12-09T17:00:00.000Z')
 assert.equal(calls[0][3].count,'exact');assert.deepEqual(calls.at(-1),['range',200,299])
 assert.equal(calls[2][1],'created_at');assert.equal(calls[3][1],'id')
 for(const [payment,key,value] of [['refund_requested','cancellation_requested',true],['refund_pending','refund_status','pending'],['refunded','refund_status','refunded']]){
  calls.length=0
  assert.equal((await req({payment})).status,200)
  assert.equal(calls[0][2].p_payment,'paid')
  assert.deepEqual(calls[2],['eq',key,value])
 }
 const legacy=await handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer example'},body:JSON.stringify({action:'orders'})}))
 assert.deepEqual(await legacy.json(),{data:[{payment_code:'SR201'}]},'cached admin pages retain the array response')
})

test('newsletter persists consent once, validates email and denies public reads/direct writes',async()=>{
 const db=new PGlite()
 try{
  await db.exec('create role anon;create role authenticated;grant usage on schema public to anon,authenticated;')
  await db.exec(await readFile(new URL('../supabase/migrations/202610200001_newsletter.sql',import.meta.url),'utf8'))
  await db.exec('set role anon')
  await db.query('select subscribe_newsletter($1)',[' TEST@example.test '])
  await db.query('select subscribe_newsletter($1)',['test@example.test'])
  await assert.rejects(db.query('select * from newsletter_subscribers'),/permission denied/)
  await assert.rejects(db.query("insert into newsletter_subscribers(email) values('bad@example.test')"),/permission denied/)
  for(const email of [null,'invalid','x@x','two @example.test','x'.repeat(250)+'@example.test'])await assert.rejects(db.query('select subscribe_newsletter($1)',[email]),/Invalid email/)
  await db.exec('reset role')
  const result=await db.query('select email,consented_at from newsletter_subscribers')
  assert.equal(result.rows.length,1);assert.equal(result.rows[0].email,'test@example.test');assert.ok(result.rows[0].consented_at)
 }finally{await db.close()}
})
