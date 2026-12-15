import test from 'node:test'
import assert from 'node:assert/strict'
import {selectedCart,writePurchaseIntent,readPurchaseIntent,checkoutItems} from '../src/purchase-selection.js'
import {authIdentity,loginIdentity,authError} from '../src/auth-flow.js'
import {syncPaidOrderCart} from '../src/payment-cart.js'
import {eligibleCare,caseTransitions} from '../src/after-sales.js'
import {receiptHtml} from '../src/receipt-document.js'
import {validateCustomer} from '../src/commerce-utils.js'
const storage=()=>{const data=new Map();return {setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)}}
test('selected checkout excludes unchecked pieces and persists an isolated intent',()=>{
 const s=storage(),cart={1:3,2:2,3:1},selection=selectedCart(cart,[2]),url=writePurchaseIntent(s,selection)
 const intent=readPurchaseIntent(s,new URL(url,'https://test').searchParams.get('purchase'))
 assert.deepEqual(intent.items,{1:3,3:1});assert.deepEqual(cart,{1:3,2:2,3:1})
 assert.deepEqual(checkoutItems(intent,{1:1,2:2}),{1:1})
 assert.throws(()=>writePurchaseIntent(s,{}),/Select at least/)
 assert.equal(readPurchaseIntent(s,'missing'),null)
})
test('buy now does not modify the bag and server-confirmed direct purchase never subtracts bag quantities',async()=>{
 const s=storage(),url=writePurchaseIntent(s,{1:1},'buy_now'),intent=readPurchaseIntent(s,new URL(url,'https://test').searchParams.get('purchase'))
 assert.deepEqual(checkoutItems(intent,{2:5}),{1:1})
 let calls=0;await syncPaidOrderCart({orderId:'buy-now-paid',payment:{status:'paid',orderState:'confirmed',checkoutSource:'buy_now'},storage:s,setCart:()=>calls++})
 assert.equal(calls,0)
})
test('receipt email is optional but malformed emails still fail validation',()=>{
 const customer={name:'Sample Customer',phone:'+84912345678',email:'',address:'123 Example Street, Ho Chi Minh City'}
 assert.deepEqual(validateCustomer(customer),{});assert.ok(validateCustomer({...customer,email:'wrong'}).email)
})
test('authentication normalizes email and rejects phone numbers',()=>{
 assert.deepEqual(authIdentity(' Test@Example.com '),{email:'test@example.com'})
 assert.throws(()=>authIdentity('0912 345 678'),/email address/)
 assert.throws(()=>authIdentity('+1 (202) 555-0123'),/email address/)
 assert.throws(()=>authIdentity('x@y'))
 assert.match(authError({code:'email_exists'}),/already registered/)
 assert.match(authError({code:'otp_expired'}),/expired/)
 assert.match(authError({code:'invalid_credentials'}),/email address or password/)
})
test('after-sales UI offers only appropriate order actions and has no direct request-to-refunded transition',()=>{
 assert.deepEqual(eligibleCare({status:'pending',order_state:'awaiting_payment'}),[])
 assert.deepEqual(eligibleCare({status:'paid',fulfillment_status:'delivered',order_state:'confirmed'}),['return','exchange','warranty','refund'])
 assert.deepEqual(eligibleCare({status:'paid',order_state:'cancelled'}),['refund'])
 assert.deepEqual(eligibleCare({status:'paid',order_state:'payment_review',fulfillment_status:'delivered'}),[])
 assert(!caseTransitions({kind:'refund',status:'requested'}).includes('refunded'))
 assert.deepEqual(caseTransitions({kind:'refund',status:'refunded'}),[])
})
test('receipt escapes all customer and product input, marks sandbox and includes line totals',()=>{
 const html=receiptHtml({number:'TEST-1',document:{name:'<script>alert(1)</script>',items:[{name:'<img src=x onerror=alert(1)>',quantity:2,price:100}],total:200,isTest:true}})
 assert(!html.includes('<script>'));assert(!html.includes('<img src='));assert(html.includes('&lt;script&gt;'));assert.match(html,/not a tax invoice/);assert.match(html,/200 VND/)
})

// Specific support intents must win over the generic word “order”.
test('FAQ routes refund and cancellation questions to the right workflow',async()=>{
 const {answerHelp}=await import('../src/support-faq.js')
 assert.equal(answerHelp('I need a refund for my order').to,'/care-policy')
 assert.match(answerHelp('Cancel my order').text,/awaiting store confirmation/)
 assert.match(answerHelp('payment receipt for order').text,/SePay Sandbox/)
 assert.equal(answerHelp('How do I clean this special material?').to,'/contact')
})

test('login uses email only',()=>{
 assert.deepEqual(loginIdentity(' Test@Example.com '),{email:'test@example.com'})
 for(const input of ['0912 345 678','+84 912 345 678','not a login','bad@'])assert.throws(()=>loginIdentity(input),/email address/)
})
