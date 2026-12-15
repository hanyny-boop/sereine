import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {paymentStep,matchesOrderFilter,orderFilters,normalizeOrderFilter,canCancelOrder,canRequestCancellation} from '../src/order-display.js'

const pending={customer_cancellation_locked:false,commerce_version:3,status:'pending',payment_method:'sepay_sandbox',order_state:'awaiting_payment',fulfillment_status:'unconfirmed'}
test('Payment actions remain limited to eligible orders',()=>{
  assert.equal(paymentStep(pending),'pay')
  assert.equal(paymentStep({...pending,order_state:'ready_for_review'}),'review')
  for(const patch of [{status:'paid'},{status:'failed'},{status:'cancelled'},{status:'expired'},{order_state:'awaiting_details'},{order_state:'payment_review'},{order_state:'confirmed',payment_method:'cod_sandbox'},{commerce_version:2},{fulfillment_status:'shipped'},{fulfillment_status:'delivered'},{fulfillment_status:'cancelled'},{cancellation_requested:true},{expires_at:'2020-01-01T00:00:00Z'}]) {
    assert.equal(paymentStep({...pending,...patch}),null,JSON.stringify(patch))
  }
})

test('Customer filters follow delivery confirmation, with payment and cancellation kept separate',()=>{
  assert.deepEqual(orderFilters.map(([,label])=>label),['All orders','Awaiting confirmation','Awaiting delivery','Delivered','Cancelled'])
  const cases=[
    [{},'confirmation'],
    [{order_state:'awaiting_details'},'confirmation'],
    [{order_state:'ready_for_review'},'confirmation'],
    [{status:'paid',order_state:'confirmed'},'confirmation'],
    [{payment_method:'cod_sandbox',order_state:'confirmed'},'confirmation'],
    [{status:'paid',order_state:'payment_review',fulfillment_status:'on_hold'},'confirmation'],
    [{status:'paid',order_state:'confirmed',fulfillment_status:'processing'},'delivery'],
    [{status:'paid',order_state:'confirmed',fulfillment_status:'shipped'},'delivery'],
    [{status:'paid',order_state:'confirmed',fulfillment_status:'on_hold',customer_cancellation_locked:true},'delivery'],
    [{payment_method:'cod_sandbox',order_state:'confirmed',fulfillment_status:'processing'},'delivery'],
    [{status:'paid',order_state:'confirmed',fulfillment_status:'delivered'},'delivered'],
    [{cancellation_requested:true},'confirmation'],
    [{status:'paid',order_state:'confirmed',fulfillment_status:'processing',cancellation_requested:true},'delivery'],
    [{status:'cancelled'},'cancelled'],
    [{status:'paid',order_state:'cancelled',fulfillment_status:'processing'},'cancelled'],
    [{status:'expired',order_state:'expired'},null],
    [{status:'failed'},null],
    [{expires_at:'2020-01-01T00:00:00Z'},null],
  ]
  for(const [patch,expected] of cases){
    const order={...pending,...patch}
    assert.equal(matchesOrderFilter(order,'all'),true)
    assert.deepEqual(orderFilters.map(([id])=>id).filter(id=>id!=='all'&&matchesOrderFilter(order,id)),expected?[expected]:[],JSON.stringify(patch))
  }
  assert.equal(normalizeOrderFilter('pending'),'confirmation')
  assert.equal(normalizeOrderFilter('active'),'delivery')
  assert.equal(normalizeOrderFilter('closed'),'cancelled')
  assert.equal(normalizeOrderFilter('invalid'),'all')
})

test('Product facts label estimates and prefer verified specifications',async()=>{
  const root=process.cwd(),tmp=await mkdtemp(resolve(root,'tests/.facts-'))
  try {
    await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';import {ProductFacts} from './src/StoreDetails.jsx';import {AccountOrder} from './src/AccountDashboard.jsx';export const facts=p=>renderToStaticMarkup(<MemoryRouter><ProductFacts product={p}/></MemoryRouter>);export const order=o=>renderToStaticMarkup(<MemoryRouter><AccountOrder order={o} products={[]}/></MemoryRouter>);`,resolveDir:root,loader:'jsx'},outfile:resolve(tmp,'render.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',define:{'import.meta.env':'{}'},logLevel:'silent'})
    const {facts,order}=await import(pathToFileURL(resolve(tmp,'render.mjs')))
    const p={name:'Test piece',price:1000,appearance:'Rounded silhouette with a pale finish',rooms:['living-room'],care:'Dust gently.',dimensions:'100 x 60 cm',material:'Oak',estimated_dimensions:'A guessed size',specifications_confirmed:false}
    let html=facts(p)
    assert(html.includes(p.appearance));assert(html.includes('Living Room'));assert(html.includes(p.care))
    for(const text of [p.dimensions,p.material,'Measurements have not been confirmed','Material composition has not been confirmed'])assert(!html.includes(text))
    assert(html.includes(p.estimated_dimensions));assert(html.includes('Approx.'));assert(html.includes('/contact?product=Test%20piece'))
    html=facts({...p,specifications_confirmed:true});assert(html.includes(p.dimensions));assert(html.includes(p.material));assert(!html.includes(p.estimated_dimensions));assert(!html.includes('Ask about this piece'))
    const o={...pending,id:'test-order',payment_mode:'sepay_sandbox',total:1000,created_at:'2026-10-26T00:00:00Z',order_items:[]}
    html=order(o);assert.equal((html.match(/>Continue payment/g)||[]).length,1);assert(html.indexOf('Continue payment')>html.indexOf('</details>'))
    html=order({...o,order_state:'ready_for_review'});assert(html.includes('>Review total'))
    html=order({...o,order_state:'awaiting_details'});assert.equal((html.match(/>Cancel order</g)||[]).length,1);assert(html.indexOf('>Cancel order<')>html.indexOf('</details>'));assert(!html.includes('Request cancellation'));assert(!html.includes('>Continue payment'));assert(!html.includes('>Review total'))
    html=order({...o,status:'paid',order_state:'confirmed',fulfillment_status:'processing'});assert(!html.includes('>Cancel order<'));assert(html.includes('>Request cancellation<'));
    html=order({...o,status:'paid',order_state:'confirmed',cancellation_requested:true});assert(html.includes('Cancellation requested'));assert(!html.includes('>Request cancellation<'));
    html=order({...o,status:'cancelled',order_state:'cancelled',cancellation_reason:'payment_timeout'});assert(html.includes('Cancelled · Payment timed out'));assert(!html.includes('>Continue payment'));
    html=order({...o,status:'paid',order_state:'cancelled',is_test:false,refund_status:'pending'});assert(html.includes('Cancelled · Awaiting refund'));assert(!html.includes('>Request cancellation<'));
  } finally {await rm(tmp,{recursive:true,force:true})}
})


test('Unpaid cancellation and paid cancellation requests have separate eligibility',()=>{
 for(const patch of [{},{order_state:'awaiting_details'},{order_state:'ready_for_review'},{order_state:'confirmed',payment_method:'cod_sandbox'},{fulfillment_status:'on_hold'}])assert.equal(canCancelOrder({...pending,...patch}),true,JSON.stringify(patch))
 for(const patch of [{status:'paid',order_state:'confirmed'},{cancellation_requested:true},{commerce_version:2},{customer_cancellation_locked:undefined},{customer_cancellation_locked:true},{status:'cancelled'},{status:'expired'},{status:'failed'},{order_state:'payment_review'},{fulfillment_status:'processing'},{fulfillment_status:'shipped'},{fulfillment_status:'delivered'},{order_state:'cancelled',status:'paid'},{fulfillment_status:'on_hold',customer_cancellation_locked:true},{expires_at:'2020-01-01T00:00:00Z'}])assert.equal(canCancelOrder({...pending,...patch}),false,JSON.stringify(patch))
})

test('Paid cancellation requests stop at dispatch and remain available during preparation',()=>{
 const paid={...pending,status:'paid',order_state:'confirmed'}
 for(const fulfillment_status of ['unconfirmed','processing','on_hold'])assert.equal(canRequestCancellation({...paid,fulfillment_status,customer_cancellation_locked:true}),true)
 for(const patch of [{status:'pending'},{commerce_version:2},{cancellation_requested:true},{fulfillment_status:'shipped'},{fulfillment_status:'delivered'},{order_state:'cancelled'},{order_state:'payment_review'}])assert.equal(canRequestCancellation({...paid,...patch}),false,JSON.stringify(patch))
})
