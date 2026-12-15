import test from 'node:test'
import assert from 'node:assert/strict'
import {safeAuthDestination,readGoogleEnabled,startGoogleSignIn,savedAuthDestination,completeGoogleSignIn} from '../src/social-auth.js'

const storage=()=>{const data=new Map();return {setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k),removeItem:k=>data.delete(k)}}
test('OAuth return paths stay on the website and cannot loop through auth',()=>{
 assert.equal(safeAuthDestination('/checkout?purchase=abc'),'/checkout?purchase=abc')
 assert.equal(safeAuthDestination('/account?section=orders'),'/account?section=orders')
 for(const path of [null,'https://example.com','//example.com','/\\example.com','/\n/example.com','/..//example.com','/%2f%2fexample.com','/%5cexample.com','/auth/callback','/login?next=/checkout','/a/../login'])assert.equal(safeAuthDestination(path),'/account',String(path))
})
test('Google button needs an explicit enabled server setting; unrelated providers do not enable it',async()=>{
 for(const value of [false,undefined,'true',1])assert.equal(await readGoogleEnabled({url:'https://auth.test',key:'public-test',fetcher:async()=>({ok:true,json:async()=>({external:{google:value,facebook:true}})})}),false)
 assert.equal(await readGoogleEnabled({url:'https://auth.test/',key:'public-test',fetcher:async(url,options)=>{
  assert.equal(url,'https://auth.test/auth/v1/settings');assert.equal(options.headers.apikey,'public-test');assert.equal(options.credentials,'omit');return {ok:true,json:async()=>({external:{google:true}})}
 }}),true)
 assert.equal(await readGoogleEnabled({url:'',key:'',fetcher:()=>assert.fail('No credentials, no request')}),false)
 await assert.rejects(()=>readGoogleEnabled({url:'https://auth.test',key:'public-test',fetcher:async()=>({ok:false})}),/could not be loaded/)
})
test('Google uses the fixed callback and preserves checkout without requesting Gmail access',async()=>{
 const saved=storage();let payload
 await startGoogleSignIn({supabase:{auth:{signInWithOAuth:async input=>{payload=input;return {error:null}}}},origin:'https://sereine.test',destination:'/checkout?purchase=abc',storage:saved,now:1000})
 assert.deepEqual(payload,{provider:'google',options:{redirectTo:'https://sereine.test/auth/callback',queryParams:{prompt:'select_account'}}})
 assert.equal(savedAuthDestination(saved,2000),'/checkout?purchase=abc')
 assert.equal(savedAuthDestination(saved,1000+31*60*1000),'/account')
 assert.equal(savedAuthDestination(saved,500),'/account')
})
test('storage failures stop OAuth before redirect and provider errors surface',async()=>{
 await assert.rejects(()=>startGoogleSignIn({supabase:{auth:{signInWithOAuth:()=>assert.fail('Must not redirect')}},origin:'https://sereine.test',storage:{setItem(){throw Error('blocked')}}}),/browser storage/)
 await assert.rejects(()=>startGoogleSignIn({supabase:{auth:{signInWithOAuth:async()=>({error:Error('Provider unavailable')})}},origin:'https://sereine.test',storage:storage()}),/Provider unavailable/)
})
test('cancelled or failed OAuth never becomes successful from an existing session',async()=>{
 for(const suffix of ['?error=access_denied','#error=access_denied','?error=server_error&error_description=private']){
  await assert.rejects(()=>completeGoogleSignIn({supabase:{auth:{getSession:()=>assert.fail('Must not reuse session')}},callbackUrl:'https://sereine.test/auth/callback'+suffix,storage:storage()}),error=>!error.message.includes('private')&&/cancelled|could not be completed/.test(error.message))
 }
})
test('callback requires both a session and server-verified matching user before returning to checkout',async()=>{
 const saved=storage()
 await startGoogleSignIn({supabase:{auth:{signInWithOAuth:async()=>({error:null})}},origin:'https://sereine.test',destination:'/checkout?purchase=abc',storage:saved})
 const options={callbackUrl:'https://sereine.test/auth/callback',storage:saved}
 await assert.rejects(()=>completeGoogleSignIn({...options,supabase:{auth:{getSession:async()=>({data:{session:null}})}}}),/missing or has expired/)
 await assert.rejects(()=>completeGoogleSignIn({...options,supabase:{auth:{getSession:async()=>({data:{session:{user:{id:'a'}}}}),getUser:async()=>({data:{user:{id:'b'}}})}}}),/could not be verified/)
 assert.equal(await completeGoogleSignIn({...options,supabase:{auth:{getSession:async()=>({data:{session:{user:{id:'a'}}}}),getUser:async()=>({data:{user:{id:'a'}}})}}}),'/checkout?purchase=abc')
 assert.equal(savedAuthDestination(saved),'/account')
})
