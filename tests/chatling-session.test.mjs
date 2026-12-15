import test from 'node:test'
import assert from 'node:assert/strict'
import {CHATLING_SESSION_KEY,chatLoginKey,clearChatlingHistory,createChatSessionTracker} from '../src/chatling-session.js'
const session=(user,id,tokenSuffix='one')=>({user:{id:user},access_token:`test.${Buffer.from(JSON.stringify({session_id:id})).toString('base64url')}.${tokenSuffix}`})
const store=()=>{const values=new Map();return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)}}
test('new logins reset chat, refresh/repeated sign-in/initial session do not',()=>{
 const storage=store();let resets=0
 const sync=createChatSessionTracker({storage,clearHistory:()=>resets++})
 assert.equal(sync('INITIAL_SESSION',null),false)
 assert.equal(sync('SIGNED_IN',session('a','login-1')),true)
 assert.equal(sync('SIGNED_IN',session('a','login-1')),false)
 assert.equal(sync('TOKEN_REFRESHED',session('a','login-1','two')),false)
 const reload=createChatSessionTracker({storage,clearHistory:()=>resets++})
 assert.equal(reload('INITIAL_SESSION',session('a','login-1','two')),false)
 assert.equal(reload('SIGNED_IN',session('a','login-2')),true)
 assert.equal(resets,2)
})
test('Google callback starts fresh and account switching and sign-out clear the previous visitor',()=>{
 const storage=store();let resets=0
 const sync=createChatSessionTracker({storage,clearHistory:()=>resets++})
 assert.equal(sync('INITIAL_SESSION',session('google-a','login-1')),true)
 assert.equal(sync('SIGNED_IN',session('b','login-2')),true)
 assert.equal(sync('SIGNED_OUT',null),true)
 assert.equal(sync('SIGNED_OUT',null),false)
 assert.equal(resets,3)
})
test('an already-open tab resets even when another tab has saved the new session marker',()=>{
 const storage=store(),sync=createChatSessionTracker({storage,clearHistory:()=>{}})
 sync('INITIAL_SESSION',null)
 storage.setItem(CHATLING_SESSION_KEY,'a:login-1')
 assert.equal(sync('SIGNED_IN',session('a','login-1')),true)
})
test('blocked storage does not repeatedly reset an active conversation',()=>{
 const storage={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}}
 const sync=createChatSessionTracker({storage,clearHistory:()=>{}})
 assert.equal(sync('SIGNED_IN',session('a','login-1')),true)
 assert.equal(sync('SIGNED_IN',session('a','login-1','refresh')),false)
})
test('failed cookie clearing is not marked complete and retries on the next auth event',()=>{
 const storage=store();let fail=true
 const sync=createChatSessionTracker({storage,clearHistory:()=>{if(fail)throw Error('blocked')}})
 assert.throws(()=>sync('SIGNED_IN',session('a','login-1')),/blocked/)
 assert.equal(storage.getItem(CHATLING_SESSION_KEY),null)
 fail=false;assert.equal(sync('SIGNED_IN',session('a','login-1')),true)
})
test('clearing history only expires this widget cookies at the same host and root path',()=>{
 const writes=[],cookies=new Map([['chtl_chats_7839567793','history'],['chtl_cus_7839567793','visitor'],['unrelated','keep']])
 const doc={get cookie(){return [...cookies].map(([k,v])=>`${k}=${v}`).join('; ')},set cookie(value){writes.push(value);cookies.delete(value.split('=')[0])}}
 clearChatlingHistory(doc,'sereine-bc0ac.web.app')
 assert.equal(doc.cookie,'unrelated=keep')
 assert.equal(writes.length,8)
 assert(writes.every(value=>value.includes('Max-Age=0; Path=/')))
 assert.equal(writes.filter(value=>value.includes('Domain=sereine-bc0ac.web.app')).length,4)
 assert.throws(()=>clearChatlingHistory({get cookie(){return 'chtl_chats_7839567793=kept'},set cookie(v){}},'example.test'),/could not be reset/)
})
test('markers contain no bearer token; malformed sessions fall back only to a stable sign-in timestamp',()=>{
 assert.equal(chatLoginKey(session('a','login-1')),'a:login-1')
 assert.equal(chatLoginKey({user:{id:'a',last_sign_in_at:'2026-12-08T10:00:00Z'},access_token:'invalid'}),'a:2026-12-08T10:00:00Z')
 assert.equal(chatLoginKey({user:{id:'a'},access_token:'invalid'}),null)
 assert.equal(chatLoginKey(null),'guest')
})
