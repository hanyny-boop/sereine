import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {webcrypto,createHmac} from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import {transform} from 'esbuild'
const source=readFileSync(new URL('../supabase/functions/sepay-webhook/index.ts',import.meta.url),'utf8').replace(/^import .*\n/gm,'')
const {code}=await transform(source,{loader:'ts',format:'cjs'})
const secret='test-only-webhook-secret',account='TEST-ACCOUNT'
function setup(){
 let handler,writes=0,paid=false,eventRecorded=false
 const client={from:table=>table==='orders'?{
  select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:'qa-order',payment_mode:'bank_transfer',total:22401000,status:paid?'paid':'pending'}})})}),
  update:()=>({eq:()=>({eq:async()=>{if(!paid){paid=true;writes++}return {error:null}}})})
 }:{insert:async()=>{if(eventRecorded)return {error:{code:'23505'}};eventRecorded=true;writes++;return {error:null}}}}
 runInNewContext(code,{createClient:()=>client,crypto:webcrypto,TextEncoder,Response,Deno:{env:{get:k=>({SEPAY_WEBHOOK_SECRET:secret,SEPAY_ACCOUNT:account}[k])},serve:h=>handler=h}})
 const send=async({event={},badSignature=false,age=0}={})=>{
  const body=JSON.stringify({id:12345,code:'DH12345678',transferType:'in',accountNumber:account,transferAmount:22401000,...event}),stamp=String(Math.floor(Date.now()/1000)-age)
  const sig=createHmac('sha256',secret).update(stamp+'.'+body).digest('hex')
  return handler(new Request('https://example.test',{method:'POST',headers:{'X-SePay-Timestamp':stamp,'X-SePay-Signature':'sha256='+(badSignature?'bad':sig)},body}))
 }
 return {send,writes:()=>writes,paid:()=>paid}
}
test('only signed incoming payment for the correct account and discounted total can pay an order',async()=>{
 const env=setup()
 assert.equal((await env.send({badSignature:true})).status,401)
 assert.equal((await env.send({age:301})).status,401)
 for(const event of [{transferAmount:24890000},{accountNumber:'WRONG'},{transferType:'out'},{transferType:undefined}]){
  const response=await env.send({event});assert.equal(response.status,200);assert.deepEqual(await response.json(),{success:true});assert.equal(env.writes(),0)
 }
 const response=await env.send();assert.equal(response.status,200);assert.deepEqual(await response.json(),{success:true});assert.equal(env.writes(),2);assert.equal(env.paid(),true)
 await env.send();assert.equal(env.writes(),2)
})
