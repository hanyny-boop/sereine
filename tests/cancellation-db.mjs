import {PGlite} from '@electric-sql/pglite'
import {readFile,readdir} from 'node:fs/promises'
const db=new PGlite()
try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select null::uuid$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);insert into auth.users values('00000000-0000-4000-8000-000000000001');`)
 const dir=new URL('../supabase/migrations/',import.meta.url)
 for(const file of (await readdir(dir)).filter(n=>n.endsWith('.sql')&&!n.includes('reservation_expiry')).sort())await db.exec(await readFile(new URL(file,dir),'utf8'))
 await db.exec("insert into admin_users(user_id) values('00000000-0000-4000-8000-000000000001')")
 await db.exec(await readFile(new URL('./customer-cancellation.sql',import.meta.url),'utf8'))
 console.log('PASS: customer/admin cancellation, paid requests, refunds, expiry, late payment, access control. Test data rolled back.')
}finally{await db.close()}
