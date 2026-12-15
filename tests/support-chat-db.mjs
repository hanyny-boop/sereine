import {PGlite} from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const db=new PGlite(),owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',admin='00000000-0000-4000-8000-000000000003'
const as=who=>db.exec(`select set_config('request.jwt.claim.sub','${who||''}',false)`)
const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0]
const send=(body,request=crypto.randomUUID(),target=null,actor=null)=>scalar('select send_support_message($1,$2,$3,$4) result',[request,body,target,actor])
const get=(target=null,before=null)=>scalar('select get_support_chat($1,$2) result',[target,before])
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;insert into auth.users(id,email) values('${owner}','owner@example.test'),('${other}','other@example.test'),('${admin}','admin@example.test');`)
 await db.exec(await readFile(new URL('../supabase/migrations/202610120001_admin.sql',import.meta.url),'utf8'))
 await db.exec(`grant select on admin_users to authenticated;insert into admin_users values('${admin}');`)
 await db.exec(await readFile(new URL('../supabase/migrations/202612070003_support_chat.sql',import.meta.url),'utf8'))
 await db.exec(`create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)$$;`)
 await db.exec(await readFile(new URL('../supabase/migrations/202612070004_support_chat_cleanup.sql',import.meta.url),'utf8'))
 await assert.rejects(send('Unauthenticated message'),/SIGN_IN_REQUIRED/)
 await as(owner)
 const request=crypto.randomUUID(),first=(await send('Please check my order.',request,null,owner)).result
 assert.equal(first.author,'customer');assert.equal(first.user_id,owner);assert.equal(first.actor_id,undefined)
 assert.equal((await send('Please check my order.',request,null,owner)).result.id,first.id)
 await assert.rejects(send('Different content',request),/MESSAGE_CONFLICT/)
 await assert.rejects(send('Forged admin reply',crypto.randomUUID(),owner),/ADMIN_REQUIRED/)
 await assert.rejects(send('Wrong logged-in account',crypto.randomUUID(),null,other),/SIGN_IN_REQUIRED/)
 await assert.rejects(send(' '.repeat(5)),/INVALID_MESSAGE/)
 await assert.rejects(send('x'.repeat(2001)),/INVALID_MESSAGE/)
 await assert.rejects(get(other),/ADMIN_REQUIRED/)
 await assert.rejects(scalar('select admin_support_inbox()'),/ADMIN_REQUIRED/)
 await as(admin)
 let inbox=(await scalar('select admin_support_inbox() result')).result
 assert.equal(inbox.threads[0].unread,1);assert.equal(inbox.threads[0].name,'owner@example.test')
 const reply=(await send('We have received your question. We will confirm the carrier before payment.',crypto.randomUUID(),owner,admin)).result
 assert.equal(reply.author,'admin')
 assert.equal((await scalar("select count(*)::int n from admin_activity where action='chat-reply'")).n,1)
 await db.query('select mark_support_read($1,$2)',[first.id,owner])
 assert.equal((await scalar('select admin_support_inbox() result')).result.threads[0].unread,0)
 await as(owner)
 assert.equal((await get()).result.unread,1)
 await db.query('select mark_support_read($1)',[reply.id])
 await db.query('select mark_support_read($1)',[first.id])
 assert.equal((await get()).result.unread,0,'An older read cannot undo a newer acknowledgement')
 await as(other)
 assert.deepEqual((await get()).result.messages,[])
 await assert.rejects(db.query('select mark_support_read($1)',[reply.id]),/MESSAGE_NOT_FOUND/)
 await db.exec('set role authenticated')
 assert.equal((await scalar('select count(*)::int n from support_messages')).n,0)
 await assert.rejects(db.exec("insert into support_threads(user_id) values(auth.uid())"),/permission denied/)
 await assert.rejects(db.exec("update support_messages set body='changed'"),/permission denied/)
 await assert.rejects(db.exec('delete from support_messages'),/permission denied/)
 await db.exec('reset role');await as(owner);await db.exec('set role authenticated')
 assert.equal((await scalar('select count(*)::int n from support_messages')).n,2)
 await db.exec('reset role');await as(admin);await db.exec('set role authenticated')
 assert.equal((await scalar('select count(*)::int n from support_messages')).n,2)
 await db.exec('reset role');await as(owner)
 for(let i=0;i<4;i++)await send('Additional question '+i)
 await assert.rejects(send('Too many requests'),/MESSAGE_LIMIT/)
 // Seed older history locally to exercise the pagination boundary, not the rate limiter.
 for(let i=0;i<65;i++)await db.query("insert into support_messages(user_id,actor_id,author,body,request_id,created_at) values($1,$1,'customer',$2,$3,now()-interval '1 day')",[owner,'Historical message '+i,crypto.randomUUID()])
 const recent=(await get()).result
 assert.equal(recent.messages.length,50);assert.equal(recent.hasMore,true)
 const older=(await get(null,recent.messages[0].id)).result
 assert.equal(older.messages.length,21);assert.equal(older.hasMore,false)
 assert.equal(new Set([...recent.messages,...older.messages].map(m=>m.id)).size,71)
 await as(null);await db.exec('set role anon');await assert.rejects(get(),/permission denied/);await db.exec('reset role')
 await as(owner);assert.equal((await get()).result.messages.length,50,'Messages survive a new session')
 // A new auth session clears only a fully answered, already-read conversation.
 const customer='00000000-0000-4000-8000-000000000004'
 await db.query('insert into auth.users(id,email) values($1,$2)',[customer,'cleanup@example.test'])
 const sessions=Array.from({length:7},()=>crypto.randomUUID())
 const login=async id=>{await as(customer);await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({session_id:id})])}
 await login(sessions[0])
 const question=(await send('Where is my delivery?')).result
 await get() // Baseline the existing session, without clearing anything.
 await as(admin)
 const answer=(await send('Your delivery is still being arranged.',crypto.randomUUID(),customer)).result
 await login(sessions[1])
 assert.equal((await get()).result.messages.length,2,'Unread admin answer survives the next sign-in')
 assert.equal((await get()).result.unread,1,'Fetching a reply is not reading it')
 await db.query('select mark_support_read($1)',[answer.id])
 assert.equal((await get()).result.messages.length,2,'Reading does not hide a reply in the same session')
 await login(sessions[0])
 assert.equal((await get()).result.messages.length,2,'Another known device does not count as a new login')
 await login(sessions[2])
 const cleared=(await get()).result
 assert.deepEqual(cleared.messages,[]);assert.equal(cleared.archivedThrough,answer.id);assert.equal(cleared.hasMore,false)
 assert.deepEqual((await get(null,answer.id+1)).result.messages,[],'Pagination cannot restore hidden history')
 await as(admin)
 assert.equal((await get(customer)).result.messages.length,2,'Admin keeps full history')
 assert.equal((await get(customer)).result.archivedThrough,0)
 await login(sessions[2])
 const next=(await send('Can I update my delivery address?')).result
 await as(admin)
 const nextReply=(await send('Please send the updated address for review.',crypto.randomUUID(),customer)).result
 await login(sessions[2]);await db.query('select mark_support_read($1)',[nextReply.id])
 await send('I have sent the new address. Please check it.')
 await login(sessions[3])
 assert.equal((await get()).result.messages.length,3,'A pending follow-up preserves the conversation and prior answer')
 await as(admin)
 const finalReply=(await send('The address update has been received.',crypto.randomUUID(),customer)).result
 await login(sessions[4])
 assert.equal((await get()).result.messages.length,4,'A newer unread answer is kept')
 await db.query('select mark_support_read($1)',[finalReply.id])
 await login(sessions[4]);assert.equal((await get()).result.messages.length,4,'Repeated callbacks and token refresh do not clear history')
 await login(sessions[5]);assert.deepEqual((await get()).result.messages,[])
 await as(admin);assert.equal((await get(customer)).result.messages.length,6,'Customer cleanup never deletes admin records')
 await as(other);await assert.rejects(get(customer),/ADMIN_REQUIRED/)
 await db.exec('set role authenticated')
 await assert.rejects(db.exec('select * from support_customer_sessions'),/permission denied/)
 await assert.rejects(db.exec('delete from support_customer_sessions'),/permission denied/)
 await assert.rejects(db.exec('update support_threads set customer_archived_through=0'),/permission denied/)
 await db.exec('reset role')
 await login(sessions[5]);await send('A new question after the previous chat was cleared.')
 await db.query("select set_config('request.jwt.claims','{}',false)")
 assert.equal((await get()).result.messages.length,1,'Missing session identity fails safely by keeping history')
 console.log('PASS: authenticated chat, account binding, private RLS, admin-only replies and inbox, immutable history, idempotency, rate limits, unread markers, pagination, new-login cleanup, unread/pending preservation and admin retention.')
}finally{await db.close()}
