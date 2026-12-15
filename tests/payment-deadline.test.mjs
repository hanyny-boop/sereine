import assert from 'node:assert/strict'
import {test} from 'node:test'
import {paymentTimeLeft,formatPaymentTime} from '../src/payment-deadline.js'
test('Payment clock uses a fixed server deadline and never goes negative',()=>{
 const start=Date.parse('2026-10-27T00:00:00Z'),due='2026-10-27T00:30:00Z'
 assert.equal(paymentTimeLeft(due,start),1800)
 assert.equal(formatPaymentTime(paymentTimeLeft(due,start)),'30:00')
 assert.equal(formatPaymentTime(paymentTimeLeft(due,start+125000)),'27:55')
 assert.equal(paymentTimeLeft(due,start+1800000),0)
 assert.equal(paymentTimeLeft(due,start+2000000),0)
 assert.equal(paymentTimeLeft(undefined,start),null)
 assert.equal(paymentTimeLeft('invalid',start),null)
})
