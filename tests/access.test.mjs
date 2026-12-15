import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {transform} from 'esbuild'
import {edgeHandler as handler} from './edge-harness.mjs'
let writes=0
const db={auth:{getUser:async token=>token==='valid'?{data:{user:{id:'customer'}}}:{data:{user:null},error:Error('bad token')}},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})}),insert:()=>{writes++;throw Error('unexpected write')}})}
const order=await handler('../supabase/functions/create-order/index.ts',db)
for(const token of [null,'bad']){const r=await order(new Request('https://example.test',{method:'POST',headers:token?{Authorization:`Bearer ${token}`}:{},body:'{}'}));assert.equal(r.status,401)}
const admin=await handler('../supabase/functions/admin-api/index.ts',db)
for(const [token,status] of [[null,401],['bad',401],['valid',403]]){const r=await admin(new Request('https://example.test',{method:'POST',headers:token?{Authorization:`Bearer ${token}`}:{},body:JSON.stringify({action:'save-product'})}));assert.equal(r.status,status)}
assert.equal(writes,0)
assert.equal((await admin(new Request('https://example.test',{method:'OPTIONS'}))).status,200)
console.log('Passed: anonymous/invalid checkout denied; anonymous/invalid/customer admin denied; no database writes; preflight allowed.')
