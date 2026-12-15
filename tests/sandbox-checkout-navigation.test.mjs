import test from 'node:test'
import assert from 'node:assert/strict'
import {sandboxCheckoutFields,openSandboxCheckout,SANDBOX_CHECKOUT_ACTION} from '../src/sandbox-checkout.js'
import {edgeHandler} from './edge-harness.mjs'
const order={orderId:'order-test',token:'token-test',code:'TEST-NAVIGATION',total:100000,orderState:'awaiting_payment',paymentMethod:'sepay_sandbox',paymentMode:'sepay_sandbox'}
async function serverPayment(){
 const db={auth:{getUser:async()=>({data:{user:{id:'test-user'}}})},rpc:async()=>({data:order})}
 const handler=await edgeHandler('../supabase/functions/create-order/index.ts',db)
 const response=await handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify({customer:{name:'Test Customer',email:'',phone:'0912345678',address:'123 Test Street, Ho Chi Minh City'},items:[{product_id:1,quantity:1}],expectedFingerprint:'test',requestId:'11111111-1111-4111-8111-111111111111'})}))
 assert.equal(response.status,200)
 return response.json()
}
test('real create-order response opens the signed Sandbox form in the same tab without a second click',async()=>{
 const payment=await serverPayment(),submitted=[];let attached=0,removed=0
 const doc={body:{appendChild(){attached++}},createElement(tag){return tag==='input'?{}:{children:[],appendChild(input){this.children.push(input)},submit(){submitted.push({action:this.action,method:this.method,target:this.target,fields:this.children.map(i=>[i.name,i.value])})},remove(){removed++}}}}
 openSandboxCheckout(payment,'vi',doc)
 assert.equal(attached,1);assert.equal(removed,1);assert.equal(submitted.length,1)
 assert.equal(submitted[0].action,SANDBOX_CHECKOUT_ACTION);assert.equal(submitted[0].method,'POST');assert.equal(submitted[0].target,'_self')
 assert.deepEqual(submitted[0].fields.slice(0,-1),payment.checkoutFields)
 assert.deepEqual(submitted[0].fields.at(-1),['lang','vi'])
 assert.deepEqual(sandboxCheckoutFields(payment,'en').at(-1),['lang','en'])
})
test('closed, paid, unconfirmed and live-payment orders never open the gateway',async()=>{
 const p=await serverPayment()
 for(const orderState of ['cancelled','expired','confirmed','ready_for_review','awaiting_details','payment_review'])assert.throws(()=>sandboxCheckoutFields({...p,orderState}))
 for(const changes of [{status:'paid'},{paymentMode:'production'},{paymentMethod:'cod_sandbox'},{checkoutAction:'https://pay.sepay.vn/v1/checkout/init'},{checkoutAction:'https://example.test/phishing'}])assert.throws(()=>sandboxCheckoutFields({...p,...changes}))
})
test('amount tampering, unsafe fields and foreign return URLs are rejected before posting',async()=>{
 const p=await serverPayment()
 const changed=(name,value)=>({...p,checkoutFields:p.checkoutFields.map(pair=>pair[0]===name?[name,value]:pair)})
 for(const [name,value] of [['order_amount','1'],['currency','USD'],['payment_method','CARD'],['signature',''],['order_invoice_number','OTHER'],['success_url','https://example.test/steal'],['cancel_url','https://sereine-bc0ac.web.app/payment-return?order_id=other&token=token-test']])assert.throws(()=>sandboxCheckoutFields(changed(name,value)))
 assert.throws(()=>sandboxCheckoutFields({...p,checkoutFields:[...p.checkoutFields,['submit','shadow-method']]}))
 assert.throws(()=>sandboxCheckoutFields({...p,checkoutFields:[...p.checkoutFields,p.checkoutFields[0]]}))
})
test('failed native navigation cleans up the form and reports the error for a safe retry',async()=>{
 const p=await serverPayment();let removed=false
 const doc={body:{appendChild(){}},createElement:tag=>tag==='input'?{}:{appendChild(){},submit(){throw Error('Navigation blocked')},remove(){removed=true}}}
 assert.throws(()=>openSandboxCheckout(p,'en',doc),/Navigation blocked/);assert.equal(removed,true)
})
